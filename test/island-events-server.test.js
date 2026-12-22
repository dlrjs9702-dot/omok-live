'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');

// v1.10.11 서버 공용 랜덤 이벤트: everyone shares the same events; a player is told only of those near; one solve
// each (the second gets 「이미 사라졌습니다」); v1.10.50 resources have separate slots and cooldowns.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const { lifeOptIn, lifeCount } = require('../test-support/life-count');
const PASSWORD = 'island-events-test';

async function boot(t, dir) {
  const port = await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, DATABASE_URL: '', ADMIN_PASSWORD: PASSWORD, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  const stop = async () => {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 4000).unref(); });
  };
  t.after(stop);
  await require('../test-support/wait-ready').waitReady(base, child); /* (364: up to 30 s -- the server starts in ~11 s on CI) */
  let ip = 0;
  async function req(route, token, body) {
    const headers = { 'X-Forwarded-For': `10.55.${Math.floor(++ip / 200) % 200}.${ip % 200 + 1}` };
    if (token) headers['X-Session-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  const admin = (await req('/api/admin/login', null, { password: PASSWORD })).data.sessionToken;
  assert.ok(admin, logs);
  const issue = async (label) => {
    const issued = await req('/api/admin/keys', admin, { label });
    return { id: issued.data.key.id, key: issued.data.html.match(/name="token" value="([^"]+)"/)[1] };
  };
  const enter = async ({ key }) => {
    const res = await fetch(base + '/guest-entry', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: key }).toString() });
    return (await res.text()).match(/data-session="([^"]+)"/)?.[1];
  };
  const release = (session) => req('/api/session/release', session, {});
  return { req, issue, enter, release, stop, logs: () => logs };
}

test('생활 서버: 완료시점·고정위치·선점·동일요청·취소·새세대·직접 수확·원장 유지', async t => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'life-server-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  let server=await boot(t,dir);let req=server.req;
  const ka=await server.issue('생활가'),kb=await server.issue('생활나');let a=await server.enter(ka),b=await server.enter(kb);
  const all=async()=> (await req('/api/test/island/events',a)).data.events;
  /* (1.10.396 CI: a random coin with all five of its old spots blocked -- TOO_FAR; eight round it at 0.9 and 1.4 m too) */ const AROUND=[[0,0],...[0.9,1.4].flatMap((r)=>[0,1,2,3,4,5,6,7].map((k)=>[Math.round(r*Math.cos(k*Math.PI/4)*100)/100,Math.round(r*Math.sin(k*Math.PI/4)*100)/100]))];
  /* (1.10.396 CI TOO_FAR: a pose is taken as a walk from my last spot and stopped at another player on that line -- the other one at (0, 8); a fresh
     entry, no last spot, beside a random tree / coin / thing) */
  const standFresh=async(s,p)=>{await req('/api/plaza/leave',s,{});return req('/api/plaza/state',s,{x:p.x,z:p.z,yaw:0,moving:true});};
  const stand=(s,p)=>req('/api/plaza/state',s,{x:p.x,z:p.z,yaw:0,moving:true});
  const list=await all();assert.ok(list.length>15);
  const one=list.find(e=>e.type.startsWith('mushroom')&&e.type!=='mushroom_blue'); /* (G4b: the common mushrooms -- 「버섯」 in the bag) */
  assert.equal((await req('/api/island/resource/start',a,{id:one.id})).data.error,'TOO_FAR');
  await stand(a,one);await stand(b,{x:one.x+1.2,z:one.z});
  assert.equal((await req('/api/island/event',a,{id:one.id})).data.error,'COLLECT_NOT_STARTED');
  const start=await req('/api/island/resource/start',a,{id:one.id});assert.equal(start.status,200);
  const rid=crypto.randomUUID();assert.equal((await req('/api/island/resource/finish',a,{id:one.id,requestId:rid})).data.error,'COLLECT_TOO_SOON');
  const moved=await stand(a,{x:0,z:8});assert.equal(moved.data.corrected,true);assert.equal(moved.data.x,one.x);
  assert.equal((await req('/api/island/resource/start',b,{id:one.id})).status,200);
  await sleep(1050);const both=await Promise.all([req('/api/island/resource/finish',a,{id:one.id,requestId:rid}),req('/api/island/resource/finish',b,{id:one.id,requestId:crypto.randomUUID()})]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const winner=both[0].status===200?a:b;
  if(winner===a){await stand(a,one);assert.equal((await req('/api/island/resource/finish',a,{id:one.id,requestId:rid})).status,200);}
  const bag=async s=>(await req('/api/island/bag',s)).data.items;
  assert.equal((await bag(winner)).find(e=>e.itemId==='mushroom').qty,1);
  assert.equal((await req('/api/island/resource/start',winner,{id:one.id})).data.error,'EVENT_GONE');
  await req('/api/island/resource/cancel',a,{});await req('/api/island/resource/cancel',b,{});
  await stand(b,{x:0,z:8});await req('/api/test/island/events',a,{grow:one.id});
  const grown=(await all()).find(e=>e.id===one.id);await stand(winner,grown);
  await req('/api/island/resource/start',winner,{id:one.id});await req('/api/island/resource/cancel',winner,{});
  assert.equal((await req('/api/island/resource/finish',winner,{id:one.id,requestId:crypto.randomUUID()})).data.error,'COLLECT_NOT_STARTED');
  const tree=(await all()).find(e=>e.type==='berry');await stand(b,{x:0,z:8});
  let fruit=null; // (a random tree: its own spot may not be stood on -- the server puts me aside; then beside it)
  for(const [dx,dz] of AROUND){await standFresh(a,{x:tree.x+dx,z:tree.z+dz});fruit=await req('/api/island/resource/start',a,{id:tree.id});if(fruit.status===200)break;}assert.equal(fruit.status,200,JSON.stringify(fruit.data));assert.equal(fruit.data.anim,'pickFruit');assert.equal(fruit.data.ms,1800);
  await sleep(1850);const picked=await req('/api/island/resource/finish',a,{id:tree.id,requestId:crypto.randomUUID()});assert.equal(picked.status,200,JSON.stringify(picked.data));
  assert.equal(picked.data.item.qty,1);assert.equal(picked.data.events.find(e=>e.id===tree.id).available,false);
  await req('/api/test/island/events',a,{grow:tree.id});const regrown=(await all()).find(e=>e.id===tree.id);assert.deepEqual([regrown.x,regrown.z],[tree.x,tree.z]);
  await req('/api/island/resource/cancel',a,{});
  const coin=(await all()).find(e=>e.type==='coin');const before=(await req('/api/donation',a)).data.balance;
  let dig=null; // (a random coin, like the tree: its own spot may not be stood on -- then beside it)
  for(const [dx,dz] of AROUND){await standFresh(a,{x:coin.x+dx,z:coin.z+dz});dig=await req('/api/island/resource/start',a,{id:coin.id});if(dig.status===200)break;}assert.equal(dig.status,200,JSON.stringify(dig.data));
  await sleep(1050);await lifeOptIn(req,a);const paid=await req('/api/island/resource/finish',a,{id:coin.id,requestId:crypto.randomUUID()});assert.equal(paid.data.points,2000);assert.equal((await req('/api/donation',a)).data.balance,before+2000);
  // G4b 채집: no daily cap (사용자 「추천대로」, v1.10.35 -- the blue mushroom a third time too), and what grows back kept over a restart
  const near=async(s,e)=>{for(const [dx,dz] of AROUND){await standFresh(s,{x:e.x+dx,z:e.z+dz});const r=await req('/api/island/resource/start',s,{id:e.id});if(r.status===200)return r;}return null;};
  const pick=async(e)=>{assert.ok(await near(a,e),e.type);await sleep(1050);return req('/api/island/resource/finish',a,{id:e.id,requestId:crypto.randomUUID()});};
  const blue=(await all()).find(e=>e.type==='mushroom_blue');
  for(let k=0;k<3;k+=1){assert.equal((await pick(blue)).status,200);await req('/api/test/island/events',a,{grow:blue.id});}
  assert.equal((await bag(a)).find(e=>e.itemId==='mushroom_blue').qty,3);assert.equal(await lifeCount(req,a,'pick',4),4,'575: 줍기 (동전 하나, 버섯 셋)');await req('/api/island/resource/cancel',a,{});
  const stick=(await all()).find(e=>e.type==='twig_branch');const got=await pick(stick);assert.equal(got.status,200);const nb=(await bag(a)).find(e=>e.itemId==='branch').qty;assert.ok(nb>=1&&nb<=3,String(nb));assert.equal(got.data.item.qty,nb); /* (362: a twig pick 1~3, the toast's count) */
  const previousIds=(await all()).map(e=>e.id);await server.stop();server=await boot(t,dir);req=server.req;a=await server.enter(ka);
  assert.equal((await bag(a)).find(e=>e.itemId==='berry').qty,1);
  assert.ok((await all()).every(e=>!previousIds.includes(e.id)));
  const again=(await all()).find(e=>e.type==='twig_branch'&&e.x===stick.x&&e.z===stick.z);assert.ok(again,'the same spot after a restart');
  assert.equal((await near(a,again)),null,'still growing back after the restart');
  // (Codex 301~310 #2) a start whose first read of it failed: tried again before anyone picks -- still growing, not open
  await server.stop();server=await boot(t,dir,{TEST_GATHER_RESTORE_FAIL:'1'});req=server.req;a=await server.enter(ka);
  const third=(await all()).find(e=>e.type==='twig_branch'&&e.x===stick.x&&e.z===stick.z);assert.ok(third);
  assert.equal((await near(a,third)),null,'still growing back after a failed first read');
});
