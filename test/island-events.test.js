'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/plaza/island-terrain.js');
const { createIslandEvents, TYPES, RESOURCE_COUNTS, REGEN_MS, ACTIVE, GAP, NEAR } = require('../lib/island-events');

// Shared life resources have per-kind slots and cooldowns; NPC requests keep their separate one-active policy.
// Placement, one taker, shared regrowth, and carried lost things use the same event engine.
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

test('생활 자원: 15개 제한 없이 모든 종류·20개 나무, 지형/길/충돌 여유', () => {
  for(const seed of [1,2,3]) {
    const ev=createIslandEvents({random:seeded(seed),now:()=>Date.parse('2026-10-08T12:00:00+09:00')});
    const list=[...ev.events.values()]; assert.equal(list.length,ACTIVE);
    for(const [type,count] of Object.entries(RESOURCE_COUNTS)) assert.equal(list.filter(e=>e.type===type).length,count,type);
    assert.equal(list.filter(e=>TYPES[e.type].npc).length,1);
    for(const e of list) if(!e.npc) {
      assert.ok(T.walkable(e.x,e.z)); const trash=e.type.endsWith('_trash'); if(!trash) assert.ok(T.walkDist(e.x,e.z)>=0.35); // (1103 4: trash may lie on a walk)
      if(trash) assert.ok(!T.onBridge?.(e.x,e.z) && !T.onStairs?.(e.x,e.z),'다리·계단 위엔 쓰레기 없음');
      assert.ok(!T.inTownhall(e.x,e.z,3));
      for(const l of T.HOME_LOTS||[]) assert.ok(Math.hypot(e.x-l.x,e.z-l.z)>7.9,'툇마루섬 집터 밖(6회차 5)');
      for(const solid of T.natureSolids()) assert.ok(Math.hypot(e.x-solid.x,e.z-solid.z)>solid.r+0.45,'player approach clear');
      if(e.type==='beach_trash') assert.ok(T.coastDist(e.x,e.z)<8);
      if(e.type==='herb') assert.ok(T.nature().trees.some(t=>Math.hypot(e.x-t.x,e.z-t.z)<3.6));
      if(TYPES[e.type].fixed) assert.ok((e.type==='stone_small'?T.nature().rocks:[...T.nature().trees,...T.nature().logs,...T.nature().flowers,...(T.nature().forest?.fallen||[]),...(T.nature().forest?.big||[])]).some(t=>Math.hypot(e.x-t.x,e.z-t.z)<3.6),e.type); /* (378: 별마루섬's mushrooms by its forest's logs and big trees too) */ /* (G4b: under a tree, by a log, in the clover by the flowers; 318: a small stone by a rock) */
    }
  }
});
test('생활 자원: 한 사람만 획득, 실패 복원, 종류별 재생·세대 변경·같은 나무', () => {
  let time=Date.parse('2026-10-08T12:00:00+09:00');
  const ev=createIslandEvents({random:seeded(7),now:()=>time});
  for(const type of Object.keys(RESOURCE_COUNTS)) {
    const bay=(p)=>{const a=Math.atan2(p.z-(T.dalmaru?.BAY_Z??1e9),p.x)*180/Math.PI;return a>=-120&&a<=-60;}; /* (409 A: the bay's crowded eight have their own test -- 해안 쓰레기) */
    const e=[...ev.events.values()].find(e=>e.type===type&&!(type==='beach_trash'&&bay(e))),original={x:e.x,z:e.z};
    const c=ev.claim(e.id,'a',e); assert.ok(c.event); assert.equal(ev.claim(e.id,'b',e).error,'GONE');
    ev.settle(c,false,'a'); const winner=ev.claim(e.id,'b',e); ev.settle(winner,true,'b');
    assert.equal(e.state,'growing');assert.equal(ev.claim(e.id,'c',e).error,'GONE');
    const ownView=()=>ev.nearby(e.x,e.z,'a').find(x=>x.id===e.id);
    assert.equal(Boolean(ownView()),type==='berry');if(e.tree) assert.equal(ownView().verb,null);
    time=e.readyAt-1;ev.expire();assert.equal(e.state,'growing');
    time++;ev.expire();assert.equal(e.state,'open');assert.equal(e.generation,2);
    if(e.tree||e.fixed) assert.deepEqual({x:e.x,z:e.z},original);else assert.ok(Math.hypot(e.x-original.x,e.z-original.z)>=15); /* (G4b: a collectable grows back on its own spot) */
  }
  const restart=createIslandEvents({random:seeded(7),now:()=>time});
  assert.ok([...restart.events.keys()].every(id=>!ev.events.has(id)),'restart claim IDs never reused');
});
test('쓰레기 길 위(1103 4): 해안·풀밭 쓰레기 일부는 길 위, 약재·버섯·동전·사탕은 여전히 길을 피함', () => {
  let onWalk = 0;
  for (const seed of [1, 2, 3, 4]) {
    const ev = createIslandEvents({ random: seeded(seed), now: () => Date.parse('2026-10-08T12:00:00+09:00') });
    for (const e of ev.events.values()) { if (e.npc) continue; if (e.type.endsWith('_trash')) { if (T.walkDist(e.x, e.z) < 0.35) onWalk += 1; } else if (['herb', 'candy'].includes(e.type) || TYPES[e.type].fixed) assert.ok(T.walkDist(e.x, e.z) >= (TYPES[e.type].fixed ? 2.5 : 0.35), e.type); } /* (G4b: the collectables 2.5 m off a walk) */
  }
  assert.ok(onWalk > 0, '길 위 쓰레기');
});
test('G4b 채집 표: 버섯 6·나뭇가지 2·네잎클로버와 잡초(자기 틀) 한 표, 가방 물건은 모두 있음, 잡초는 이벤트 아님', () => {
  const G = require('../lib/island-gather'); const I = require('../lib/island-items');
  assert.deepEqual(Object.keys(G.TABLE).sort(), [...Object.keys(G.KINDS), 'weed'].sort());
  for (const [k, row] of Object.entries(G.TABLE)) assert.ok(I.itemDef(row.item), `${k} -> ${row.item}`);
  assert.equal(TYPES.weed, undefined); assert.equal(Object.keys(G.KINDS).filter((k) => k.startsWith('mushroom_')).length, 9); /* (378: 별마루섬's three) */
});
test('생활 경제: 단가 유지·공용 재생 공급 565,000P/h 이하, 개인 일일 상한 없음', () => { // (1103 4: trash 8·6 -> 32·28, +24·22 at 1,000P six an hour; the 경제 값 to turn it down)
  const I=require('../lib/island-items');let hourly=0;
  for(const [type,count] of Object.entries(RESOURCE_COUNTS)){const d=TYPES[type];hourly+=count*(d.points || I.priceOf(d.item))*(d.pick?(d.pick[0]+d.pick[1])/2:(d.qty||1))*3600000/REGEN_MS[type];} /* (362: a twig pick 1~3, its average) */
  assert.ok(hourly<=565000,String(hourly));assert.ok(hourly>=555000,String(hourly)); /* (1.10.332 사용자 78A: twigs 34 -> 60 spots, 3 h -> 2 h -- 526,667/h; 362 사용자 1A 2A: 2 a pick, 1 h -- twigs 12,000 -> 48,000/h, 560,167/h) */assert.equal(I.DAILY_CAP,Infinity); /* (G4b: the random six 「버섯」 36,000/h went into the 83 collectables, about 31,700/h) */
});

test('공용 이벤트: 분실물은 주운 사람만 주인에게 돌려주고, 돌려주면 끝난다', () => {
  let t = 1_000_000;
  const ev = createIslandEvents({ random: seeded(5), now: () => t }); let lost;
  for (let k = 0; k < 60 && !lost; k += 1) { // photo requests are taken until someone has lost something
    const npcEvent = [...ev.events.values()].find((e) => TYPES[e.type].npc);
    if (npcEvent.type === 'lost') lost = npcEvent;
    else { t = Math.max(t, npcEvent.arriveAt || 0) + 1; ev.settle(ev.claim(npcEvent.id, 'guest:z', npcEvent), true, 'guest:z'); } // (v1.10.274: the islander there first)
  }
  assert.ok(lost, '분실물 이벤트');
  const item = { x: lost.x, z: lost.z }; const owner = lost.npc;
  assert.ok(Math.hypot(item.x - owner.x, item.z - owner.z) > 12);
  const view = ev.nearby(owner.x, owner.z, 'guest:a');
  assert.equal(view.find((v) => v.kind === 'lost_owner').verb, '말 걸기', '줍기 전에는 주인이 부탁한다(v1.10.34)');
  const pick = ev.claim(lost.id, 'guest:a', item);
  assert.equal(pick.action, 'pickup');
  assert.deepEqual(ev.settle(pick, true, 'guest:a'), { carried: lost.id });
  assert.equal(ev.nearby(owner.x, owner.z, 'guest:a').find((v) => v.kind === 'lost_owner').verb, '돌려주기');
  assert.equal(ev.nearby(owner.x, owner.z, 'guest:b').find((v) => v.kind === 'lost_owner').verb, null, '다른 사람에게는 돌려주기 없음');
  assert.equal(ev.claim(lost.id, 'guest:b', owner).error, 'GONE');
  const back = ev.claim(lost.id, 'guest:a', owner);
  assert.equal(back.action, 'return');
  assert.equal(ev.settle(back, true, 'guest:a').removed, lost.id);
  assert.equal([...ev.events.values()].filter((e) => TYPES[e.type].npc).length, 1, '다음 NPC 이벤트');
  // an NPC event nobody takes up ends after a while and another starts
  const next = [...ev.events.values()].find((e) => TYPES[e.type].npc);
  t += 26 * 60 * 1000;
  assert.ok(ev.expire().includes(next.id));
  assert.equal(ev.size(), ACTIVE - RESOURCE_COUNTS.candy);
});

test('공용 이벤트: 플레이어에게는 가까운 것만 알린다', () => {
  const ev = createIslandEvents({ random: seeded(11) });
  const all = [...ev.events.values()];
  const near = ev.nearby(0, 0, 'guest:a');
  assert.ok(near.length < all.length + 1);
  for (const v of near) assert.ok(Math.hypot(v.x, v.z) <= NEAR);
});

// 6회차 5 「집 아래에 물건이 구현돼서 집을 수가 없어」: a lost thing never lies on a 툇마루섬 house lot (before: ~1 in 3)
test('분실물 자리: 툇마루섬 집터에는 놓이지 않는다', () => {
  let n = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    const ev = createIslandEvents({ random: seeded(seed), now: () => Date.parse('2026-10-25T12:00:00+09:00') });
    for (let k = 0; k < 15; k += 1) { const e = ev.spawnLost(); if (!e) continue; n += 1; for (const l of T.HOME_LOTS || []) assert.ok(Math.hypot(e.x - l.x, e.z - l.z) > 7.9, `${e.x},${e.z}`); }
  }
  assert.ok(n > 100, `${n}`);
});

// v1.10.32 운반: a lost thing I carry is mine to see wherever I am (its owner's place, for the map), and the account's
// carry is known for the others' view; nobody else carries it
test('운반: 주운 분실물은 어디서든 내 목록에 남고(주인 위치), 다른 계정에는 없다', () => {
  const { createIslandEvents } = require('../lib/island-events');
  let t = 1_000_000;
  const ev = createIslandEvents({ now: () => t, random: (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })() });
  const lost = ev.spawnLost();
  assert.ok(lost && lost.npc);
  const claimed = ev.claim(lost.id, 'acc-a', { x: lost.x, z: lost.z });
  assert.equal(claimed.action, 'pickup');
  ev.settle(claimed, true, 'acc-a');
  const far = ev.nearby(lost.x + 300, lost.z + 300, 'acc-a');
  assert.deepEqual(far.filter((e) => e.kind === 'carrying'), [{ id: lost.id, kind: 'carrying', x: lost.npc.x, z: lost.npc.z, verb: null }]);
  assert.equal(ev.nearby(lost.x, lost.z, 'acc-b').some((e) => e.kind === 'carrying'), false);
  assert.equal(ev.carryOf('acc-a'), lost.id); assert.equal(ev.carryOf('acc-b'), null);
  const back = ev.claim(lost.id, 'acc-a', { x: lost.npc.x, z: lost.npc.z });
  assert.equal(back.action, 'return'); ev.settle(back, true, 'acc-a');
  assert.equal(ev.carryOf('acc-a'), null);
  // a thing still carried by someone else does not stop the next one (tests make one each)
  const one = ev.spawnLost(); ev.settle(ev.claim(one.id, 'acc-c', { x: one.x, z: one.z }), true, 'acc-c');
  assert.ok(ev.spawnLost()?.npc);
  t += 1;
});

// v1.10.34 부탁: talking to the owner of a thing not found yet changes nothing but that I now see it from anywhere (it
// stays where it is, nothing paid); too far is refused; once it is carried there is nothing to ask
test('부탁: 주인에게 말 걸면 그 계정만 멀리서도 물건이 보이고, 멀면 거절, 주운 뒤에는 부탁 없음', () => {
  const { createIslandEvents } = require('../lib/island-events');
  const ev = createIslandEvents({ now: () => 1_000_000, random: (() => { let s = 11; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })() });
  const lost = ev.spawnLost();
  const far = { x: lost.x + 200, z: lost.z + 200 };
  assert.equal(ev.claim(lost.id, 'acc-a', far, { owner: true }).error, 'TOO_FAR');
  assert.equal(ev.nearby(far.x, far.z, 'acc-a').some((e) => e.kind === 'lost_item'), false);
  const owner = ev.nearby(lost.npc.x, lost.npc.z, 'acc-a').find((e) => e.kind === 'lost_owner');
  assert.equal(owner.verb, '말 걸기');
  const talk = ev.claim(lost.id, 'acc-a', { x: lost.npc.x, z: lost.npc.z }, { owner: true });
  assert.equal(talk.action, 'talk'); assert.equal(talk.points, 10000); // v1.10.35 단가
  assert.ok(ev.nearby(far.x, far.z, 'acc-a').some((e) => e.kind === 'lost_item' && e.id === lost.id));
  assert.equal(ev.nearby(far.x, far.z, 'acc-b').some((e) => e.kind === 'lost_item'), false);
  ev.settle(ev.claim(lost.id, 'acc-a', { x: lost.x, z: lost.z }), true, 'acc-a');
  assert.equal(ev.nearby(lost.npc.x, lost.npc.z, 'acc-b').find((e) => e.kind === 'lost_owner').verb, null);
  assert.equal(ev.nearby(lost.npc.x, lost.npc.z, 'acc-a').find((e) => e.kind === 'lost_owner').verb, '돌려주기');
});

// v1.10.39 섬 전체 할로윈: candy bags lie about only in October (Asia/Seoul) and are gone when November comes
test('사탕 주머니 이벤트: 10월에만 나오고 11월이 되면 사라진다', () => {
  let t = Date.parse('2026-10-15T12:00:00+09:00'); let seen = 0;
  for (let seed = 1; seed <= 12; seed += 1) { const ev = createIslandEvents({ random: seeded(seed), now: () => t }); seen += [...ev.events.values()].filter((e) => e.type === 'candy').length; }
  assert.ok(seen > 0, '10월에는 사탕 주머니가 놓인다');
  const ev = createIslandEvents({ random: seeded(3), now: () => t });
  t = Date.parse('2026-11-01T00:01:00+09:00'); ev.expire();
  assert.equal([...ev.events.values()].filter((e) => e.type === 'candy').length, 0);
  assert.equal(ev.size(), ACTIVE - RESOURCE_COUNTS.candy, '계절 종료시 사탕 슬롯만 제외');
});

// v1.10.46: the island's October night (decor, bats, moon) is off from 1 November 00:00 in Seoul, on all of October
test('할로윈 화면: 10월 내내 켜지고 11월 1일 0시(서울)에 꺼진다', () => {
  const T = require('../public/plaza/island-terrain.js');
  assert.equal(T.isHalloween(Date.parse('2026-10-01T00:00:00+09:00')), true);
  assert.equal(T.isHalloween(Date.parse('2026-10-31T23:59:59+09:00')), true);
  assert.equal(T.isHalloween(Date.parse('2026-11-01T00:00:00+09:00')), false);
  assert.equal(T.isHalloween(Date.parse('2026-09-30T23:59:59+09:00')), false);
});


test('주민 이벤트: 같은 주민 ID·대기 위치를 모두에게 보내며 지급 실패/반환/만료도 예약과 일치한다', () => {
  let time=Date.parse('2026-10-08T12:00:00+09:00');
  const ev=createIslandEvents({random:seeded(19),now:()=>time,working:(n)=>n>=10}); // (as the server without its roster: the ten walk)
  const e=ev.spawnLost(); assert.ok(e);
  assert.ok(Number.isInteger(e.resident) && e.resident>=0 && e.resident<10);
  const ownerA=ev.nearby(e.npc.x,e.npc.z,'a').find(v=>v.id===e.id&&v.kind==='lost_owner');
  const ownerB=ev.nearby(e.npc.x,e.npc.z,'b').find(v=>v.id===e.id&&v.kind==='lost_owner');
  assert.deepEqual(ownerA,ownerB);
  assert.equal(ownerA.resident,e.resident);
  assert.equal(ev.residents()[e.resident].hold.eventId,e.id);
  assert.ok(T.walkable(ownerA.x,ownerA.z));
  assert.ok(!T.onBridge(ownerA.x,ownerA.z),'다리를 피한 공용 대기');
  const grab=ev.claim(e.id,'a',e); ev.settle(grab,false,'a');
  assert.equal(e.state,'open'); assert.equal(ev.residents()[e.resident].hold.eventId,e.id);
  const picked=ev.claim(e.id,'a',e); ev.settle(picked,true,'a');
  assert.equal(ev.claim(e.id,'b',e.npc).error,'GONE');
  time+=1000;
  const returned=ev.claim(e.id,'a',e.npc); assert.equal(returned.action,'return');
  ev.settle(returned,true,'a');
  assert.equal(ev.events.has(e.id),false);
  assert.equal(ev.residents()[e.resident].hold.returning,true);
  assert.equal([...ev.events.values()].filter(v=>TYPES[v.type].npc).length,1);
  time+=2100;
  assert.notEqual(ev.residents()[e.resident].hold?.eventId,e.id);
  const next=ev.spawnLost(); assert.ok(next);
  const take=ev.claim(next.id,'a',next); ev.settle(take,true,'a');
  time+=15*60*1000+1; ev.expire();
  assert.equal(ev.events.has(next.id),false);
  assert.notEqual(ev.residents()[next.resident].hold?.eventId,next.id);
  assert.equal(ev.nearby(next.npc.x,next.npc.z,'a').some(v=>v.id===next.id),false);
});

// Q2 사진 부탁 B안 (gamecenter-notes docs/interact-quests-20261029.md 1): the tourist stands in a photo spot; a word (asked) and
// then a shot from that spot, 2 s on, within 12 m pays -- not a word alone, not before asking, not from outside the spot
// v1.10.274 사진 부탁은 주민이 (docs/photo-request-residents-20261108.md 2·5): an islander free then (no post) is held and walks
// to a place in the spot, off any fishing place; on the way no 사진 부탁 (not there yet); the same islander not twice a day;
// with no one free, no request at all
test('사진 부탁은 주민이: 쉬는 주민을 잡아 명소로 걸어감(도착 전엔 부탁 없음), 낚시 자리 밖, 말 걸기 → 2초 뒤 같은 명소에서 찍어야 돈, 같은 주민 하루 한 번, 쉬는 주민 없으면 안 나옴', () => {
  const Fishing=require('../lib/island-fishing');
  let t=Date.parse('2026-10-08T12:00:00+09:00'); const now=()=>t;
  let found=false;
  for(let k=0;k<200&&!found;k++) {
    t+=37000; const ev=createIslandEvents({random:seeded(k+1),now});
    const e=[...ev.events.values()].find(v=>v.type==='photo');
    if(!e) continue;
    found=true;
    const spot=Fishing.photoSpotAt(e.x,e.z); assert.ok(spot,'명소 안'); assert.equal(e.spot,spot.id);
    for(let dx=-3.5;dx<=3.5;dx+=0.5) for(let dz=-3.5;dz<=3.5;dz+=0.5) if(Math.hypot(dx,dz)<=3.5) assert.ok(!T.canFish(e.x+dx,e.z+dz),'낚시 자리 밖');
    assert.ok(Number.isInteger(e.resident)); const hold=ev.residents()[e.resident].hold; assert.equal(hold.eventId,e.id); assert.deepEqual([hold.x,hold.z],[e.x,e.z]); assert.ok(hold.arriveAt>t,'걸어가는 중');
    const w0=ev.residentWalkAt(e.resident); assert.ok(w0,'걸어가는 자리'); assert.ok(Math.hypot(w0.x-e.x,w0.z-e.z)<=150,'150 m 안에서 고름'); // (총괄: talked to as they walk, not stopped -- where they are now; a long way, not chosen)
    const on=ev.nearby(e.x,e.z,'a').find(v=>v.id===e.id); assert.equal(on.arriving,true); assert.equal(on.verb,null); assert.equal(ev.claim(e.id,'a',e).error,'NOT_THERE');
    t=e.arriveAt+1; assert.equal(ev.residentWalkAt(e.resident),null,'도착');
    const a=ev.nearby(e.x,e.z,'a').find(v=>v.id===e.id); const b=ev.nearby(e.x,e.z,'b').find(v=>v.id===e.id);
    assert.deepEqual(a,b); assert.equal(a.resident,e.resident); assert.equal(a.asked,false); assert.equal(a.arriving,false); assert.equal(a.verb,'말 걸기');
    assert.equal(ev.claim(e.id,'a',e,{shot:true}).error,'NOT_ASKED'); // (a shot before a word)
    assert.equal(ev.claim(e.id,'a',e).action,'photoAsk'); assert.equal(ev.nearby(e.x,e.z,'a').find(v=>v.id===e.id).asked,true); assert.equal(ev.nearby(e.x,e.z,'a').find(v=>v.id===e.id).verb,null);
    assert.equal(ev.claim(e.id,'a',e,{shot:true}).error,'TOO_SOON'); t+=2100;
    const far={x:e.x+30,z:e.z}; assert.equal(ev.claim(e.id,'a',far,{shot:true}).error,'PHOTO_FAR');
    const out=[1,2,3,4,5,6,7,8,9,10,11].map(d=>[{x:e.x+d,z:e.z},{x:e.x-d,z:e.z},{x:e.x,z:e.z+d},{x:e.x,z:e.z-d}]).flat().find(p=>Fishing.photoSpotAt(p.x,p.z)?.id!==spot.id);
    if(out) assert.equal(ev.claim(e.id,'a',out,{shot:true}).error,'OFF_SPOT'); // (12 m off but outside the spot)
    assert.equal(ev.claim(e.id,'b',e).action,'photoAsk'); // (another asks too, each their own)
    const claim=ev.claim(e.id,'a',e,{shot:true}); assert.equal(claim.action,'points'); assert.equal(claim.points,6000);
    assert.equal(ev.claim(e.id,'b',e,{shot:true}).error,'GONE');
    ev.settle(claim,true,'a');
    { const h=ev.residents()[e.resident]?.hold; assert.ok(h,'찍은 뒤 잠깐 그 자리 (292 B)'); t+=4100; assert.equal(ev.residents()[e.resident]?.hold?.eventId===e.id,false,'4초 뒤 다시 걸음'); t-=4100; }
    const restart=createIslandEvents({random:seeded(k+1),now});
    assert.ok(restart.residents().every(r=>r.hold?.eventId!==e.id));
    // the same islander not asked again today: photo requests made one after another never take them
    const n=e.resident; for(let j=0;j<12;j++){ const p=ev.spawnLost('photo'); if(p) assert.notEqual(p.resident,n,'같은 주민 하루 한 번'); }
  }
  assert.ok(found,'실제 사진 이벤트 검증');
  // no islander free (all at their posts): no photo request -- never a stranger instead
  const none=createIslandEvents({random:seeded(3),now,working:()=>true});
  assert.equal(none.spawnLost('photo'),null); assert.ok([...none.events.values()].every(v=>v.type!=='photo'));
  // (#462 CI island-projects:64: one stood 0.6 m from the fountain's plaque, 「말 걸기」 over it) never within 3.5 m of a door
  // or a 섬 가꾸기 sign, plaque or keeper
  const P=require('../public/plaza/island-projects.js'); const marks=[...Object.values(T.SPOTS).map(s=>s.face?{x:s.face[0],z:s.face[1]}:s),...Object.values(P.SITES).flatMap(s=>[s.sign,s.plaque,s.keeper])];
  let photos=0; for(let k=0;k<60;k++){ const ev=createIslandEvents({random:seeded(500+k),now}); for(let j=0;j<6;j++) ev.spawnLost('photo'); for(const e of ev.events.values()) if(e.type==='photo'){ photos+=1; for(const q of marks) assert.ok(Math.hypot(e.x-q.x,e.z-q.z)>=3.5,`${e.x},${e.z} 문·명판 옆`); } }
  assert.ok(photos>=20,`사진 부탁 ${photos}개 확인`);
});

test('주민 예약: 플레이어가 선점한 대기 위치는 고르지 않고 비워지면 공용 의뢰를 채운다',()=>{
  const N=require('../public/plaza/island-npcs');const time=Date.parse('2026-10-08T12:00:00+09:00');
  let people=Array.from({length:N.COUNT},(_,n)=>N.at(n,time));
  const ev=createIslandEvents({random:seeded(7),now:()=>time,occupied:()=>people});
  assert.equal([...ev.events.values()].filter(e=>TYPES[e.type].npc&&e.type!=='photo'&&e.resident!=null).length,0,'플레이어가 서 있는 주민 대기점을 피한다'); // (v1.10.274: a photo request's islander walks to its spot -- the spot itself kept clear of people)
  const photos=new Set([...ev.events.values()].filter(e=>e.type==='photo').map(e=>e.id)); assert.ok(ev.residents().every(s=>!s.hold||photos.has(s.hold.eventId)));
  people=[];ev.expire();assert.equal([...ev.events.values()].filter(e=>TYPES[e.type].npc).length,1,'자리가 비면 다음 조회에서 복구');
});

// Q2 해안 쓰레기 (gamecenter-notes docs/interact-quests-20261029.md 4, 사용자 「중앙 만 옆 해변엔 안 나와?」 → 「더 자주 나오게」):
// of the beach's eight, two always on 윤슬만's middle beach (the bay's rim, -120°~-60° round (0, BAY_Z)) -- at the first fill
// and when one picked there grows again
test('해안 쓰레기: 여덟 중 둘은 늘 윤슬만 가운데 해변(채울 때·주워서 다시 생길 때)', () => {
  const T = require('../public/plaza/island-terrain.js');
  if (!T.dalmaru) return;
  const inBay = (p) => { const a = (Math.atan2(p.z - T.dalmaru.BAY_Z, p.x) * 180) / Math.PI; return a >= -120 && a <= -60; };
  for (let seed = 1; seed <= 6; seed += 1) {
    let t = Date.parse('2026-11-08T12:00:00+09:00'); const ev = createIslandEvents({ random: seeded(seed), now: () => t });
    const beach = () => [...ev.events.values()].filter((e) => e.type === 'beach_trash');
    assert.equal(beach().length, RESOURCE_COUNTS.beach_trash, `seed ${seed}`); assert.equal(beach().filter(inBay).length, 8, `seed ${seed} 처음`);
    for (let round = 0; round < 3; round += 1) { // (the bay's picked, then grown again: still two there)
      const e = beach().find((x) => inBay(x) && x.state === 'open'); const c = ev.claim(e.id, 'a', e); ev.settle(c, true, 'a');
      t += REGEN_MS.beach_trash + 1000; ev.expire();
      assert.equal(beach().filter((x) => x.state === 'open').length, RESOURCE_COUNTS.beach_trash, `seed ${seed} round ${round}`);
      assert.equal(beach().filter(inBay).length, 8, `seed ${seed} round ${round}`);
    }
  }
});
