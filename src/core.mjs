import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, open, readFile, unlink, statfs } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const scrypt = promisify(scryptCallback);
export const CHUNK_SIZE = 4 * 1024 * 1024;
export const now = () => Date.now();
export const token = () => randomBytes(32).toString('base64url');
export const hash = value => createHash('sha256').update(value).digest('hex');
export class AppError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') { super(message); this.status = status; this.code = code; }
}
export const need = (condition, status, message, code) => { if (!condition) throw new AppError(status, message, code); };
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return { salt, digest: (await scrypt(password, salt, 64)).toString('hex') };
}
export function validPassword(password) {
  need(typeof password === 'string' && password.length >= 10 && password.length <= 128,
    400, 'Parol 10–128 ta belgidan iborat bo‘lsin.');
}
export function textField(value, name, max = 200, required = true) {
  need(typeof value === 'string', 400, `${name} matn bo‘lishi kerak.`);
  const result = value.trim();
  need((!required || result.length > 0) && result.length <= max && !/[\x00-\x1f\x7f]/.test(result), 400, `${name} noto‘g‘ri.`);
  return result;
}
export function validKey(value) {
  const key = textField(value, 'Fayl kaliti', 700);
  need(!key.startsWith('/') && !key.includes('\\') && !key.split('/').some(x => !x || x === '.' || x === '..'), 400, 'Fayl yo‘li noto‘g‘ri.');
  return key;
}
export async function jsonBody(req, max = 32 * 1024) {
  need((req.headers['content-type'] || '').split(';')[0] === 'application/json', 415, 'JSON so‘rov yuboring.');
  need(Number(req.headers['content-length'] || 0) <= max, 413, 'So‘rov juda katta.');
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; need(size <= max, 413, 'So‘rov juda katta.'); chunks.push(chunk); }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    need(body !== null && typeof body === 'object' && !Array.isArray(body), 400, 'JSON obyekt yuboring.');
    return body;
  } catch (error) { if (error instanceof AppError) throw error; throw new AppError(400, 'JSON formatida xatolik.'); }
}
export function json(res, status, data) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
export async function freeDisk(directory) {
  const info = await statfs(directory); return Number(info.bavail) * Number(info.bsize);
}
export async function acquireLock(directory) {
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, 'server.lock');
  try {
    const handle = await open(filename, 'wx');
    await handle.writeFile(String(process.pid)); await handle.close();
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = Number(await readFile(filename, 'utf8'));
    let running = false;
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); running = true; } catch (e) { running = e.code !== 'ESRCH'; }
    }
    if (running) throw new Error('Bu DATA_DIR bilan server allaqachon ishlayapti. Avval uni to‘xtating.');
    await unlink(filename); return acquireLock(directory);
  }
  return () => unlink(filename).catch(() => {});
}
export function openStore(directory) {
  const db = new DatabaseSync(path.join(directory, 'orbit.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, digest TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS buckets (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS objects (id TEXT PRIMARY KEY, bucket_id TEXT NOT NULL REFERENCES buckets(id), key TEXT NOT NULL, latest_version TEXT, deleted_at INTEGER, created_at INTEGER NOT NULL, UNIQUE(bucket_id,key));
    CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, object_id TEXT NOT NULL REFERENCES objects(id) ON DELETE CASCADE, number INTEGER NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, mime TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(object_id,number));
    CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, bucket_id TEXT NOT NULL REFERENCES buckets(id), key TEXT NOT NULL, size INTEGER NOT NULL, mime TEXT NOT NULL, fingerprint TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'uploading', object_id TEXT, version_id TEXT, error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS parts (upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE, number INTEGER NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY(upload_id,number));
    CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, downloads INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY, label TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, prefix TEXT NOT NULL, scope TEXT NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_objects_bucket ON objects(bucket_id,deleted_at,key);
    CREATE INDEX IF NOT EXISTS idx_versions_object ON versions(object_id,number);
    CREATE INDEX IF NOT EXISTS idx_uploads_state ON uploads(state,updated_at);
    CREATE INDEX IF NOT EXISTS idx_audit_time ON audit(created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
    `);
  migrateBilling(db);
  const store = {
    db,
    get(sql, ...params) { return db.prepare(sql).get(...params); },
    all(sql, ...params) { return db.prepare(sql).all(...params); },
    run(sql, ...params) { return db.prepare(sql).run(...params); },
    tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    audit(action, target, detail = '', ownerId = null) {
      const r = store.run('INSERT INTO audit(action,target,detail,created_at,owner_id) VALUES(?,?,?,?,?)', action, target, detail, now(), ownerId);
      if (Number(r.lastInsertRowid) % 64 === 0) store.run('DELETE FROM audit WHERE id <= ?', Number(r.lastInsertRowid) - 5000);
    },
    used(ownerId) { return ownerId === undefined ? store.get('SELECT COALESCE(SUM(size),0) n FROM versions').n : store.get('SELECT COALESCE(SUM(v.size),0) n FROM versions v JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=?', ownerId).n; }
  };
  return store;
}

// Additive migration: existing objects, versions and blobs retain their original IDs.
function migrateBilling(db) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version >= 2) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
      ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN email TEXT;
      ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';
      ALTER TABLE buckets ADD COLUMN owner_id INTEGER REFERENCES users(id);
      ALTER TABLE api_keys ADD COLUMN owner_id INTEGER REFERENCES users(id);
      ALTER TABLE audit ADD COLUMN owner_id INTEGER REFERENCES users(id);
      UPDATE users SET role='admin' WHERE id=(SELECT MIN(id) FROM users);
      UPDATE buckets SET owner_id=(SELECT MIN(id) FROM users);
      UPDATE api_keys SET owner_id=(SELECT MIN(id) FROM users);
      UPDATE audit SET owner_id=(SELECT MIN(id) FROM users);
      CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL;
      CREATE INDEX buckets_owner ON buckets(owner_id);
      CREATE INDEX keys_owner ON api_keys(owner_id);
      CREATE INDEX audit_owner ON audit(owner_id,id);
      CREATE TABLE subscriptions (user_id INTEGER PRIMARY KEY REFERENCES users(id), plan_id TEXT NOT NULL DEFAULT 'free', expires_at INTEGER, updated_at INTEGER NOT NULL);
      INSERT INTO subscriptions(user_id,updated_at) SELECT id,created_at FROM users;
      CREATE TABLE billing_orders (
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), plan_id TEXT NOT NULL,
        plan_name TEXT NOT NULL, quota_bytes INTEGER NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL,
        period_days INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reference TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, submitted_at INTEGER, decided_at INTEGER,
        decided_by INTEGER REFERENCES users(id), activated_until INTEGER);
      CREATE INDEX orders_owner ON billing_orders(user_id,created_at);
      CREATE INDEX orders_status ON billing_orders(status,created_at);
      CREATE UNIQUE INDEX orders_active ON billing_orders(user_id) WHERE status IN ('pending','submitted');
      PRAGMA user_version=2;
      COMMIT;
    `);
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
