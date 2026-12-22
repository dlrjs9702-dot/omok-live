'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

// Pinned notices remain first. Release notices use semantic patch versions rather
// than potentially inaccurate publication timestamps; ordinary notices use dates.
// (검토 C 12-22: there are far more than BOARD_ROWS release notices, so an ordinary one -- a festival's start, Monday's new
// goods, a scheduled one -- never got on the board: one of the last FRESH_MS goes before them, an older one after)
const BOARD_ROWS = 50; const FRESH_MS = 7 * 86_400_000;
function releaseVersion(row) {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(String(row.releaseKey || row.release_key || ''));
  return match ? match.slice(1).map(Number) : null;
}

function compareAnnouncements(a, b, now) {
  const pinOrder = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
  if (pinOrder) return pinOrder;
  const left = releaseVersion(a);
  const right = releaseVersion(b);
  if (Boolean(left) !== Boolean(right)) {
    const fresh = now - Date.parse((left ? b : a).createdAt) < FRESH_MS;
    return Boolean(left) === fresh ? 1 : -1;
  }
  if (left) {
    for (let i = 0; i < 3; i += 1) {
      if (left[i] !== right[i]) return right[i] - left[i];
    }
  }
  return String(b.createdAt || b.created_at || '').localeCompare(String(a.createdAt || a.created_at || ''));
}
const boardOf = (rows, now = Date.now()) => rows.slice().sort((a, b) => compareAnnouncements(a, b, now)).slice(0, BOARD_ROWS);

function map(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    pinned: Boolean(row.pinned),
    releaseKey: row.release_key || row.releaseKey || null,
    createdAt: row.created_at?.toISOString?.() || row.created_at || row.createdAt,
    updatedAt: row.updated_at?.toISOString?.() || row.updated_at || row.updatedAt,
  };
}

class JsonAnnouncementStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.rows = [];
    this.queue = Promise.resolve();
  }
  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const loaded = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
      this.rows = Array.isArray(loaded) ? loaded.map(row => ({ pinned: false, releaseKey: null, ...row })) : [];
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      await this.save();
    }
  }
  async save() {
    const json = JSON.stringify(this.rows, null, 2);
    this.queue = this.queue.then(async () => {
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, json, { encoding: 'utf8', mode: 0o600 }); /* (보안 #10) */
      await fs.rename(tmp, this.filePath);
    });
    return this.queue;
  }
  async list() {
    return boardOf(this.rows).map(row => ({ ...row }));
  }
  async create(title, body, pinned = false) {
    const at = new Date().toISOString();
    const row = { id: crypto.randomUUID(), title, body, pinned: Boolean(pinned), releaseKey: null, createdAt: at, updatedAt: at };
    this.rows.unshift(row);
    await this.save();
    return { ...row };
  }
  async update(id, title, body, pinned = false) {
    const row = this.rows.find(item => item.id === id);
    if (!row) return null;
    Object.assign(row, { title, body, pinned: Boolean(pinned), updatedAt: new Date().toISOString() });
    await this.save();
    return { ...row };
  }
  async remove(id) {
    const index = this.rows.findIndex(item => item.id === id);
    if (index < 0) return false;
    this.rows.splice(index, 1);
    await this.save();
    return true;
  }
  async seedReleases(releases) {
    let changed = false;
    for (const release of releases) {
      const existing = this.rows.find(row => row.releaseKey === release.key
        || String(row.title).toLowerCase().includes(release.key.toLowerCase() + ' '));
      if (existing) {
        if (!existing.releaseKey) { existing.releaseKey = release.key; changed = true; }
        else if (existing.title !== release.title || existing.body !== release.body || existing.createdAt !== release.publishedAt) {
          Object.assign(existing, { title: release.title, body: release.body, createdAt: release.publishedAt });
          changed = true;
        }
        continue;
      }
      this.rows.push({ id: crypto.randomUUID(), title: release.title, body: release.body, pinned: false,
        releaseKey: release.key, createdAt: release.publishedAt, updatedAt: release.publishedAt });
      changed = true;
    }
    const nickname = this.rows.filter(row => /닉네임.*변경.*안내/.test(row.title))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (nickname && !nickname.pinned) { nickname.pinned = true; nickname.updatedAt = new Date().toISOString(); changed = true; }
    if (changed) await this.save();
    return changed;
  }
}

class PostgresAnnouncementStore {
  constructor(connectionString) {
    const { Pool } = require('pg');
    const useSsl = !/localhost|127\.0\.0\.1|\.internal(?::|\/|$)/i.test(connectionString);
    this.pool = require('./db-pool')(new Pool({ connectionString, ssl: useSsl ? { rejectUnauthorized: false } : false, max: 2, connectionTimeoutMillis: 10000, statement_timeout: 10000, query_timeout: 12000 }));
  }
  async init() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS announcements (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await this.pool.query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false');
    await this.pool.query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS release_key text');
    await this.pool.query('CREATE UNIQUE INDEX IF NOT EXISTS announcements_release_key_idx ON announcements(release_key) WHERE release_key IS NOT NULL');
  }
  async list() {
    const result = await this.pool.query('SELECT id, title, body, pinned, release_key, created_at, updated_at FROM announcements ORDER BY pinned DESC, created_at DESC');
    return boardOf(result.rows.map(map));
  }
  async create(title, body, pinned = false) {
    const result = await this.pool.query('INSERT INTO announcements(id,title,body,pinned) VALUES ($1,$2,$3,$4) RETURNING *', [crypto.randomUUID(), title, body, Boolean(pinned)]);
    return map(result.rows[0]);
  }
  async update(id, title, body, pinned = false) {
    const result = await this.pool.query('UPDATE announcements SET title=$2,body=$3,pinned=$4,updated_at=now() WHERE id=$1 RETURNING *', [id, title, body, Boolean(pinned)]);
    return map(result.rows[0]);
  }
  async remove(id) {
    const result = await this.pool.query('DELETE FROM announcements WHERE id=$1 RETURNING id', [id]);
    return result.rowCount > 0;
  }
  // 384 부팅 무게: one read and only the rows that differ written -- it was two queries a release (550 at 383, 6~15 s of
  // the start) and every release row rewritten on every start
  async seedReleases(releases) {
    const { rows } = await this.pool.query('SELECT id, title, body, pinned, release_key, created_at FROM announcements');
    const at = (row) => new Date(row.created_at).getTime();
    let changed = false;
    for (const release of releases) {
      const like = `${release.key.toLowerCase()} `;
      const existing = rows.filter((row) => row.release_key === release.key || String(row.title).toLowerCase().includes(like))
        .sort((a, b) => at(b) - at(a))[0];
      if (existing) {
        if (!existing.release_key) {
          await this.pool.query('UPDATE announcements SET release_key=$2 WHERE id=$1', [existing.id, release.key]);
          existing.release_key = release.key; changed = true;
        } else if (existing.title !== release.title || existing.body !== release.body || at(existing) !== new Date(release.publishedAt).getTime()) {
          await this.pool.query('UPDATE announcements SET title=$2,body=$3,created_at=$4 WHERE id=$1',
            [existing.id, release.title, release.body, release.publishedAt]);
          Object.assign(existing, { title: release.title, body: release.body, created_at: release.publishedAt }); changed = true;
        }
        continue;
      }
      const row = { id: crypto.randomUUID(), title: release.title, body: release.body, pinned: false, release_key: release.key, created_at: release.publishedAt };
      await this.pool.query(`INSERT INTO announcements(id,title,body,pinned,release_key,created_at,updated_at)
        VALUES ($1,$2,$3,false,$4,$5,$5) ON CONFLICT DO NOTHING`,
      [row.id, row.title, row.body, row.release_key, row.created_at]);
      rows.push(row); changed = true;
    }
    const nickname = rows.filter((row) => /닉네임.*변경.*안내/.test(row.title)).sort((a, b) => at(b) - at(a))[0];
    if (nickname && !nickname.pinned) { await this.pool.query('UPDATE announcements SET pinned=true, updated_at=now() WHERE id=$1', [nickname.id]); changed = true; }
    return changed;
  }
}

async function createAnnouncementStore({ dataDir, databaseUrl }) {
  if (databaseUrl) {
    const store = new PostgresAnnouncementStore(databaseUrl);
    await require('./boot-guard').initWithRetry(() => store.init(), { name: '공지사항 저장소' }); /* (보안 #12 · 463 A: never the JSON file once a database is set) */
    console.log('공지사항 저장소: PostgreSQL');
    return store;
  }
  const store = new JsonAnnouncementStore(path.join(dataDir, 'announcements.json'));
  await store.init();
  console.log('공지사항 저장소: 로컬 JSON');
  return store;
}

module.exports = { createAnnouncementStore, JsonAnnouncementStore, PostgresAnnouncementStore };
