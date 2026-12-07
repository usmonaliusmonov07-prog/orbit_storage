import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, mkdir, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { AppError, need, now, token, hash, safeEqual, passwordHash, validPassword, textField, jsonBody, json, freeDisk, acquireLock, openStore, CHUNK_SIZE } from './core.mjs';
import { UploadManager } from './uploads.mjs';
import { Payme } from './payme.mjs';
import { Billing, PLANS, publicUser, registrationFields } from './billing.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SESSION_AGE = 12 * 3600 * 1000;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const numeric = (value, fallback, min, max) => {
  if (value === null || value === undefined) return fallback;
  const n = Number(value); need(Number.isInteger(n) && n >= min && n <= max, 400, 'Sahifa yoki limit noto‘g‘ri.'); return n;
};
const objectSelect = `SELECT o.*, b.name bucket_name, v.size, v.sha256, v.mime, v.number version_number, v.created_at updated_at,
  (SELECT COUNT(*) FROM versions x WHERE x.object_id=o.id) version_count FROM objects o JOIN buckets b ON b.id=o.bucket_id JOIN versions v ON v.id=o.latest_version`;

export async function createApplication(options = {}) {
  const config = {
    directory: path.resolve(options.directory || process.env.DATA_DIR || path.join(ROOT, 'storage')),
    quota: options.quota ?? Number(process.env.QUOTA_GB || 20) * 1024 ** 3,
    maxFile: options.maxFile ?? Number(process.env.MAX_FILE_GB || 2) * 1024 ** 3,
    secure: options.secure ?? process.env.COOKIE_SECURE === '1',
    origin: options.origin || process.env.APP_ORIGIN || '',
    host: options.host || process.env.HOST || '127.0.0.1',
    paymentInstructions: options.paymentInstructions ?? process.env.PAYMENT_INSTRUCTIONS ?? '',
    recipientName: options.recipientName ?? process.env.PAYMENT_RECIPIENT_NAME ?? 'Usmonali Usmonov',
    recipientCard: options.recipientCard ?? process.env.PAYMENT_RECIPIENT_CARD ?? '4916 9912 0007 3364',
    paymeMerchantId: options.paymeMerchantId ?? process.env.PAYME_MERCHANT_ID ?? '',
    paymeKey: options.paymeKey ?? process.env.PAYME_KEY ?? '',
    paymeLogin: options.paymeLogin ?? process.env.PAYME_LOGIN ?? 'Paycom',
    paymeTest: options.paymeTest ?? process.env.PAYME_TEST_MODE !== '0'
  };
  if (!Number.isSafeInteger(config.quota) || config.quota <= 0 || !Number.isSafeInteger(config.maxFile) || config.maxFile <= 0) throw new Error('QUOTA_GB va MAX_FILE_GB musbat son bo‘lsin.');
  if (config.origin && !/^https?:\/\/[^/]+$/.test(config.origin)) throw new Error('APP_ORIGIN to‘liq origin bo‘lishi kerak: https://example.uz');
  if (config.paymeMerchantId && !/^[a-zA-Z0-9_-]{1,100}$/.test(config.paymeMerchantId)) throw new Error('PAYME_MERCHANT_ID noto‘g‘ri.');
  if (!config.paymeTest && config.paymeKey && !config.origin.startsWith('https://')) throw new Error('Payme live uchun HTTPS APP_ORIGIN kerak.');
  await mkdir(config.directory, { recursive: true });
  const unlock = await acquireLock(config.directory);
  let store;
  try { store = openStore(config.directory); } catch (e) { await unlock(); throw e; }
  const billing = new Billing(store, config);
  const payme = new Payme(store, config, billing);
  billing.payme = payme;
  const uploads = new UploadManager(store, config, billing);
  try { await uploads.recover(); } catch (e) { store.db.close(); await unlock(); throw e; }
  const staticFiles = new Map();
  for (const filename of ['index.html', 'app.js', 'billing-ui.js', 'style.css', 'billing.css', 'checkout.css', 'icon.svg']) {
    staticFiles.set(`/${filename}`, { content: await readFile(path.join(ROOT, 'public', filename)), mime: MIME[path.extname(filename)] });
  }
  const started = now(), metrics = { requests: 0, errors: 0, durations: [] }, attempts = new Map();
  let authJobs = 0, closing = false;
  function cookie(res, value, age = SESSION_AGE / 1000) {
    res.setHeader('Set-Cookie', `orbit_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${config.secure ? '; Secure' : ''}`);
  }
  function newSession(res, user) {
    const value = token(), csrf = token();
    store.run('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(?,?,?,?)', hash(value), user.id, csrf, now() + SESSION_AGE);
    cookie(res, value); return { user: publicUser(user), csrf };
  }
  function auth(req) {
    const bearer = req.headers.authorization?.match(/^Bearer (.{20,200})$/)?.[1];
    if (bearer) {
      const key = store.get('SELECT * FROM api_keys WHERE token_hash=?', hash(bearer));
      need(key, 401, 'API kaliti noto‘g‘ri yoki bekor qilingan.');
      if (!key.last_used || now() - key.last_used > 60000) store.run('UPDATE api_keys SET last_used=? WHERE id=?', now(), key.id);
      const user = store.get('SELECT * FROM users WHERE id=?', key.owner_id);
      need(user, 401, 'Kalit egasi topilmadi.');
      return { api: true, scope: key.scope, user_id: user.id, role: user.role, username: user.username };
    }
    const value = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('orbit_session='))?.slice(14);
    if (!value) return null;
    const session = store.get('SELECT s.*,u.username,u.role,u.full_name FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires_at>?', hash(value), now());
    return session ? { ...session, api: false } : null;
  }
  function requireAuth(req, identity, sessionOnly = false) {
    need(identity, 401, 'Davom etish uchun tizimga kiring.', 'AUTH_REQUIRED');
    need(!sessionOnly || !identity.api, 403, 'Bu amal faqat boshqaruv panelida bajariladi.');
    if (!['GET', 'HEAD'].includes(req.method)) {
      if (identity.api) need(identity.scope === 'write', 403, 'Bu API kaliti faqat o‘qish uchun.');
      else need(safeEqual(req.headers['x-csrf-token'] || '', identity.csrf), 403, 'Sessiya tekshiruvi muvaffaqiyatsiz. Sahifani yangilang.', 'CSRF_ERROR');
    }
  }
  function getObject(id, includeDeleted = false, ownerId) {
    const row = ownerId === undefined ? store.get(`${objectSelect} WHERE o.id=?`, id) : store.get(`${objectSelect} WHERE o.id=? AND b.owner_id=?`, id, ownerId);
    need(row && (includeDeleted || !row.deleted_at), 404, 'Fayl topilmadi.'); return row;
  }
  async function sendObject(req, res, object, version, inline = false) {
    const filename = path.join(config.directory, 'blobs', version.id);
    let file;
    try { file = await stat(filename); } catch { throw new AppError(503, 'Fayl diskda topilmadi. Zaxira nusxani tekshiring.'); }
    need(file.size === version.size, 503, 'Fayl hajmi o‘zgargan. Yaxlitlikni tekshiring.');
    const etag = `"${version.sha256}"`;
    res.setHeader('ETag', etag); res.setHeader('Accept-Ranges', 'bytes');
    if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
    let start = 0, end = version.size - 1, status = 200;
    if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range'] === etag)) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2]) || version.size === 0) { res.setHeader('Content-Range', `bytes */${version.size}`); throw new AppError(416, 'Byte oralig‘i noto‘g‘ri.'); }
      if (!match[1]) { const suffix = Number(match[2]); start = Math.max(0, version.size - suffix); if (!suffix) start = version.size; }
      else { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), end); }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= version.size) { res.setHeader('Content-Range', `bytes */${version.size}`); throw new AppError(416, 'Byte oralig‘i noto‘g‘ri.'); }
      status = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${version.size}`);
    }
    const displayName = object.key.split('/').pop();
    const ascii = displayName.replace(/[^\x20-\x7e]|["\\]/g, '_');
    const allowInline = inline && /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf)$/.test(version.mime);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Content-Type', allowInline ? version.mime : 'application/octet-stream');
    res.setHeader('Content-Disposition', `${allowInline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(displayName).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)}`);
    res.setHeader('Content-Length', version.size === 0 ? 0 : end - start + 1);
    res.writeHead(status);
    if (req.method === 'HEAD' || !version.size) return res.end();
    await pipeline(createReadStream(filename, { start, end, highWaterMark: 256 * 1024 }), res);
  }

  async function route(req, res) {
    need(req.url.length <= 8192 && req.url.startsWith('/'), 400, 'So‘rov manzili noto‘g‘ri.');
    const url = new URL(req.url, 'http://localhost'), pathname = url.pathname, method = req.method;
    const expectedOrigin = config.origin || `${config.secure ? 'https' : 'http'}://${req.headers.host}`;
    const host = req.headers.host?.toLowerCase() || '';
    const localHosts = ['localhost', '127.0.0.1', '[::1]'].map(h => `${h}:${req.socket.localPort}`);
    need(config.origin ? host === new URL(config.origin).host.toLowerCase() : localHosts.includes(host), 403, 'Host manzili ruxsat etilmagan. Tarmoq uchun APP_ORIGIN sozlang.');
    if (!['GET', 'HEAD'].includes(method) && req.headers.origin) need(req.headers.origin === expectedOrigin, 403, 'Boshqa saytdan kelgan so‘rov rad etildi.');
    if (pathname === '/api/health' && method === 'GET') return json(res, 200, { ok: true, service: 'Orbit Storage', uptime: Math.floor((now() - started) / 1000) });
    if (pathname === '/' || staticFiles.has(pathname)) {
      need(method === 'GET' || method === 'HEAD', 405, 'Usul qo‘llanmaydi.');
      const file = staticFiles.get(pathname === '/' ? '/index.html' : pathname);
      res.writeHead(200, { 'Content-Type': file.mime, 'Content-Length': file.content.length, 'Cache-Control': 'no-cache' });
      return res.end(method === 'HEAD' ? undefined : file.content);
    }
    const shared = /^\/s\/([A-Za-z0-9_-]{43})$/.exec(pathname);
    if (shared && ['GET', 'HEAD'].includes(method)) {
      const share = store.get('SELECT s.*,v.object_id FROM shares s JOIN versions v ON v.id=s.version_id WHERE s.token_hash=? AND s.expires_at>?', hash(shared[1]), now());
      need(share, 404, 'Havola mavjud emas, bekor qilingan yoki muddati tugagan.');
      const object = getObject(share.object_id), version = store.get('SELECT * FROM versions WHERE id=?', share.version_id);
      if (method === 'GET') store.run('UPDATE shares SET downloads=downloads+1 WHERE id=?', share.id);
      return sendObject(req, res, object, version);
    }
    if (pathname === '/api/plans' && method === 'GET') return json(res, 200, { plans: PLANS, payment_mode: payme.ready ? 'payme' : 'manual' });
    if (pathname === '/api/payme') return payme.handle(req, res);
    const identity = auth(req);
    if (pathname === '/api/session' && method === 'GET') {
      return json(res, 200, { initialized: !!store.get('SELECT id FROM users LIMIT 1'), ...(identity && !identity.api ? { user: publicUser(identity), csrf: identity.csrf } : {}) });
    }
    if (['/api/setup', '/api/login', '/api/register'].includes(pathname) && method === 'POST') {
      const key = req.socket.remoteAddress, old = attempts.get(key), attempt = old && old.until > now() ? old : { count: 0, until: now() + 300000 };
      attempt.count++; attempts.set(key, attempt);
      need(attempt.count <= 12, 429, 'Kirish urinishlari ko‘p. 5 daqiqadan so‘ng qayta urinib ko‘ring.');
      need(authJobs < 3, 429, 'Kirish tekshirilmoqda. Biroz kuting.'); authJobs++;
      try {
        const body = await jsonBody(req), username = textField(body.username, 'Login', 40);
        need(/^[a-zA-Z0-9_.-]{3,40}$/.test(username), 400, 'Login: 3–40 ta lotin harfi, raqam, nuqta, chiziq.');
        let user;
        if (pathname === '/api/setup') {
          need(['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress), 403, 'Birinchi administratorni server kompyuterida yarating.');
          need(!store.get('SELECT id FROM users LIMIT 1'), 409, 'Administrator allaqachon yaratilgan.');
          validPassword(body.password);
          const result = await passwordHash(body.password);
          need(!store.get('SELECT id FROM users LIMIT 1'), 409, 'Administrator allaqachon yaratilgan.');
          store.run("INSERT INTO users(username,salt,digest,created_at,role) VALUES(?,?,?,?,'admin')", username, result.salt, result.digest, now());
          user = store.get('SELECT * FROM users WHERE username=?', username);
          store.run('INSERT INTO subscriptions(user_id,updated_at) VALUES(?,?)', user.id, now());
          store.audit('account.create', username, '', user.id);
        } else if (pathname === '/api/register') {
          need(store.get("SELECT id FROM users WHERE role='admin' LIMIT 1"), 409, 'Avval server administratori hisobini yarating.');
          const fields = registrationFields(body); validPassword(body.password);
          const result = await passwordHash(body.password);
          user = store.tx(() => {
            need(!store.get('SELECT id FROM users WHERE username=? OR email=?', username, fields.email), 409, 'Login yoki email band. Boshqasini tanlang.');
            store.run('INSERT INTO users(username,salt,digest,created_at,full_name,email,phone) VALUES(?,?,?,?,?,?,?)', username, result.salt, result.digest, now(), fields.full_name, fields.email, fields.phone);
            const created = store.get('SELECT * FROM users WHERE username=?', username);
            store.run('INSERT INTO subscriptions(user_id,updated_at) VALUES(?,?)', created.id, now());
            if (body.plan_id !== 'free') billing.createOrder(created.id, body.plan_id);
            store.audit('account.register', username, fields.full_name, created.id);
            return created;
          });
        } else {
          need(typeof body.password === 'string' && body.password.length <= 128, 400, 'Parolni kiriting.');
          user = store.get('SELECT * FROM users WHERE username=?', username);
          const result = await passwordHash(body.password, user?.salt || 'constant-timing-dummy-salt');
          need(user && safeEqual(result.digest, user.digest), 401, 'Login yoki parol noto‘g‘ri.');
          store.audit('account.login', username, '', user.id);
        }
        attempts.delete(key); return json(res, 200, newSession(res, user));
      } finally { authJobs--; }
    }
    requireAuth(req, identity);
    const uid = identity.user_id;
    const audit = (action, target, detail = '') => store.audit(action, target, detail, uid);
    if (await billing.route(req, res, pathname, url, identity)) return;
    if (pathname === '/api/logout' && method === 'POST') {
      requireAuth(req, identity, true); store.run('DELETE FROM sessions WHERE token_hash=?', identity.token_hash); cookie(res, '', 0); return json(res, 200, { ok: true });
    }
    if (pathname === '/api/password' && method === 'POST') {
      requireAuth(req, identity, true);
      need(authJobs < 3, 429, 'Server band.'); authJobs++;
      try {
        const body = await jsonBody(req); validPassword(body.password);
        need(typeof body.current === 'string' && body.current.length <= 128, 400, 'Joriy parol kerak.');
        const user = store.get('SELECT * FROM users WHERE id=?', identity.user_id);
        const old = await passwordHash(body.current, user.salt); need(safeEqual(old.digest, user.digest), 403, 'Joriy parol noto‘g‘ri.');
        const result = await passwordHash(body.password);
        // Prevent a concurrent password change from being overwritten using an obsolete password.
        const current = store.get('SELECT digest FROM users WHERE id=?', user.id);
        need(current.digest === user.digest, 409, 'Parol o‘zgargan. Qayta kiring.');
        store.tx(() => {
          store.run('UPDATE users SET salt=?,digest=? WHERE id=?', result.salt, result.digest, user.id);
          store.run('DELETE FROM sessions WHERE user_id=?', uid); audit('account.password', user.username);
        });
        return json(res, 200, newSession(res, user));
      } finally { authJobs--; }
    }
    if (pathname === '/api/stats' && method === 'GET') {
      const total = store.get('SELECT COUNT(*) count,COALESCE(SUM(v.size),0) size FROM objects o JOIN versions v ON v.id=o.latest_version JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? AND o.deleted_at IS NULL', uid);
      return json(res, 200, {
        objects: total.count, current_bytes: total.size, used_bytes: store.used(uid), quota_bytes: billing.account(uid).plan.quota_bytes,
        buckets: store.get('SELECT COUNT(*) n FROM buckets WHERE owner_id=?', uid).n,
        versions: store.get('SELECT COUNT(*) n FROM versions v JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=?', uid).n,
        trash: store.get('SELECT COUNT(*) n FROM objects o JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? AND o.deleted_at IS NOT NULL', uid).n,
        uploads: store.get("SELECT COUNT(*) n FROM uploads u JOIN buckets b ON b.id=u.bucket_id WHERE b.owner_id=? AND u.state IN ('uploading','completing')", uid).n,
        shares: store.get('SELECT COUNT(*) n FROM shares s JOIN versions v ON v.id=s.version_id JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? AND s.expires_at>?', uid, now()).n,
        recent: store.all(`${objectSelect} WHERE b.owner_id=? AND o.deleted_at IS NULL ORDER BY v.created_at DESC LIMIT 5`, uid),
        activity: store.all('SELECT * FROM audit WHERE owner_id=? ORDER BY id DESC LIMIT 6', uid),
        daily: store.all("SELECT date(v.created_at/1000,'unixepoch') day,COUNT(*) count,COALESCE(SUM(v.size),0) bytes FROM versions v JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? AND v.created_at>? GROUP BY day ORDER BY day", uid, now() - 7 * 86400000)
      });
    }
    if (pathname === '/api/system' && method === 'GET') {
      requireAuth(req, identity, true);
      if (identity.role !== 'admin') return json(res, 200, { version: '3.0.0', quota_bytes: billing.account(uid).plan.quota_bytes, max_file_bytes: config.maxFile, chunk_bytes: CHUNK_SIZE });
      const durations = [...metrics.durations].sort((a, b) => a - b);
      return json(res, 200, { version: '3.0.0', node: process.version, storage_path: config.directory, uptime: Math.floor((now() - started) / 1000), memory_bytes: process.memoryUsage().rss, disk_free: await freeDisk(config.directory), used_bytes: store.used(), quota_bytes: config.quota, max_file_bytes: config.maxFile, chunk_bytes: CHUNK_SIZE, active_workers: uploads.workers.size, active_chunks: uploads.activeParts, requests: metrics.requests, errors: metrics.errors, p95_ms: durations.length ? durations[Math.floor((durations.length - 1) * .95)] : 0 });
    }
    if (pathname === '/api/buckets' && method === 'GET') return json(res, 200, { items: store.all(`SELECT b.*,COUNT(o.id) object_count,COALESCE(SUM(v.size),0) size FROM buckets b LEFT JOIN objects o ON o.bucket_id=b.id AND o.deleted_at IS NULL LEFT JOIN versions v ON v.id=o.latest_version WHERE b.owner_id=? GROUP BY b.id ORDER BY b.name`, uid) });
    if (pathname === '/api/buckets' && method === 'POST') {
      const body = await jsonBody(req), name = textField(body.name, 'Bucket nomi', 63);
      need(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name), 400, 'Bucket nomi 3–63 ta kichik harf, raqam yoki chiziqdan iborat bo‘lsin.');
      need(!store.get('SELECT id FROM buckets WHERE name=?', name), 409, 'Bunday nomli bucket mavjud.');
      need(store.get('SELECT COUNT(*) n FROM buckets WHERE owner_id=?', uid).n < 100, 400, 'Bucketlar limiti: 100.');
      const description = textField(body.description || '', 'Izoh', 250, false), id = randomUUID();
      store.run('INSERT INTO buckets(id,name,description,created_at,owner_id) VALUES(?,?,?,?,?)', id, name, description, now(), uid); audit('bucket.create', name);
      return json(res, 201, store.get('SELECT * FROM buckets WHERE id=?', id));
    }
    let match = /^\/api\/buckets\/([a-f0-9-]{36})$/.exec(pathname);
    if (match && method === 'DELETE') {
      const bucket = store.get('SELECT * FROM buckets WHERE id=? AND owner_id=?', match[1], uid); need(bucket, 404, 'Bucket topilmadi.');
      need(!store.get('SELECT id FROM objects WHERE bucket_id=? LIMIT 1', bucket.id) && !store.get("SELECT id FROM uploads WHERE bucket_id=? AND state!='complete' LIMIT 1", bucket.id), 409, 'Bucket bo‘sh emas. Fayllar, savatcha va yuklashlarni tekshiring.');
      store.tx(() => { store.run('DELETE FROM uploads WHERE bucket_id=?', bucket.id); store.run('DELETE FROM buckets WHERE id=?', bucket.id); audit('bucket.delete', bucket.name); });
      return json(res, 200, { ok: true });
    }
    if (pathname === '/api/objects' && method === 'GET') {
      const page = numeric(url.searchParams.get('page'), 1, 1, 1000000), limit = numeric(url.searchParams.get('limit'), 25, 1, 100), q = url.searchParams.get('q') || '';
      need(q.length <= 200, 400, 'Qidiruv juda uzun.');
      let where = url.searchParams.get('trash') === '1' ? 'o.deleted_at IS NOT NULL' : 'o.deleted_at IS NULL'; const params = [uid]; where += ' AND o.bucket_id IN (SELECT id FROM buckets WHERE owner_id=?)';
      if (url.searchParams.get('bucket')) { where += ' AND o.bucket_id=?'; params.push(url.searchParams.get('bucket')); }
      if (q) { where += " AND o.key LIKE ? ESCAPE '\\'"; params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`); }
      const sort = { newest: 'v.created_at DESC,o.id', name: 'o.key COLLATE NOCASE,o.id', largest: 'v.size DESC,o.id', oldest: 'v.created_at ASC,o.id' }[url.searchParams.get('sort') || 'newest'];
      need(sort, 400, 'Saralash turi noto‘g‘ri.');
      const total = store.get(`SELECT COUNT(*) n FROM objects o WHERE ${where}`, ...params).n;
      return json(res, 200, { items: store.all(`${objectSelect} WHERE ${where} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
    }
    match = /^\/api\/objects\/([a-f0-9-]{36})(?:\/(download|restore|purge|versions|share))?$/.exec(pathname);
    if (match) {
      const object = getObject(match[1], true, uid), action = match[2];
      if (!action && method === 'GET') return json(res, 200, { ...object, versions: store.all('SELECT * FROM versions WHERE object_id=? ORDER BY number DESC', object.id) });
      if (action === 'download' && ['GET', 'HEAD'].includes(method)) {
        need(!object.deleted_at, 404, 'Fayl savatchada.');
        const version = store.get('SELECT * FROM versions WHERE object_id=? AND id=?', object.id, url.searchParams.get('version') || object.latest_version);
        need(version, 404, 'Versiya topilmadi.'); return sendObject(req, res, object, version, url.searchParams.get('inline') === '1');
      }
      if (!action && method === 'DELETE') {
        store.tx(() => {
          store.run('UPDATE objects SET deleted_at=? WHERE id=?', now(), object.id);
          store.run('DELETE FROM shares WHERE version_id IN (SELECT id FROM versions WHERE object_id=?)', object.id);
          audit('object.trash', object.key);
        }); return json(res, 200, { ok: true });
      }
      if (action === 'restore' && method === 'POST') {
        store.run('UPDATE objects SET deleted_at=NULL WHERE id=?', object.id); audit('object.restore', object.key); return json(res, 200, { ok: true });
      }
      if (action === 'purge' && method === 'DELETE') {
        need(object.deleted_at, 409, 'Avval faylni savatchaga o‘tkazing.');
        const versions = store.all('SELECT id FROM versions WHERE object_id=?', object.id);
        store.tx(() => { store.run('DELETE FROM objects WHERE id=?', object.id); audit('object.purge', object.key); });
        for (const version of versions) await unlink(path.join(config.directory, 'blobs', version.id)).catch(() => {});
        return json(res, 200, { ok: true });
      }
      if (action === 'versions' && method === 'POST') {
        const body = await jsonBody(req), version = store.get('SELECT id,number FROM versions WHERE object_id=? AND id=?', object.id, body.version_id);
        need(version, 404, 'Versiya topilmadi.');
        store.run('UPDATE objects SET latest_version=?,deleted_at=NULL WHERE id=?', version.id, object.id); audit('version.restore', object.key, `v${version.number}`); return json(res, 200, { ok: true });
      }
      if (action === 'share' && method === 'POST') {
        need(!object.deleted_at, 409, 'Savatchadagi faylni ulashib bo‘lmaydi.');
        const body = await jsonBody(req), hours = Number(body.hours || 1);
        need([1, 24, 168].includes(hours), 400, 'Havola muddati: 1, 24 yoki 168 soat.');
        need(store.get('SELECT COUNT(*) n FROM shares s JOIN versions v ON v.id=s.version_id JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? AND s.expires_at>?', uid, now()).n < 500, 429, 'Faol havolalar limiti: 500.');
        const secret = token(), id = randomUUID(), expires = now() + hours * 3600000;
        store.run('INSERT INTO shares(id,token_hash,version_id,expires_at,created_at) VALUES(?,?,?,?,?)', id, hash(secret), object.latest_version, expires, now()); audit('share.create', object.key, `${hours} soat`);
        return json(res, 201, { id, path: `/s/${secret}`, expires_at: expires });
      }
    }
    if (pathname === '/api/uploads' && method === 'POST') return json(res, 201, await uploads.init(await jsonBody(req), uid));
    if (pathname === '/api/uploads' && method === 'GET') return json(res, 200, { items: store.all("SELECT u.*,b.name bucket_name,(SELECT COALESCE(SUM(size),0) FROM parts p WHERE p.upload_id=u.id) received FROM uploads u JOIN buckets b ON b.id=u.bucket_id WHERE b.owner_id=? AND u.state!='complete' ORDER BY u.created_at DESC LIMIT 20", uid), chunk_size: CHUNK_SIZE, max_file_bytes: config.maxFile });
    match = /^\/api\/uploads\/([a-f0-9-]{36})(?:\/(complete|parts\/(\d+)))?$/.exec(pathname);
    if (match) {
      need(store.get('SELECT u.id FROM uploads u JOIN buckets b ON b.id=u.bucket_id WHERE u.id=? AND b.owner_id=?', match[1], uid), 404, 'Yuklash topilmadi.');
      if (!match[2] && method === 'GET') return json(res, 200, uploads.status(match[1]));
      if (!match[2] && method === 'DELETE') { await uploads.cancel(match[1]); return json(res, 200, { ok: true }); }
      if (match[3] !== undefined && method === 'PUT') return json(res, 200, await uploads.putPart(req, match[1], Number(match[3])));
      if (match[2] === 'complete' && method === 'POST') return json(res, 202, uploads.complete(match[1]));
    }
    if (pathname === '/api/shares' && method === 'GET') return json(res, 200, { items: store.all('SELECT s.id,s.created_at,s.expires_at,s.downloads,v.number version_number,o.key,b.name bucket_name FROM shares s JOIN versions v ON v.id=s.version_id JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE b.owner_id=? ORDER BY s.created_at DESC LIMIT 500', uid) });
    match = /^\/api\/shares\/([a-f0-9-]{36})$/.exec(pathname);
    if (match && method === 'DELETE') { need(store.get('SELECT s.id FROM shares s JOIN versions v ON v.id=s.version_id JOIN objects o ON o.id=v.object_id JOIN buckets b ON b.id=o.bucket_id WHERE s.id=? AND b.owner_id=?', match[1], uid), 404, 'Havola topilmadi.'); store.run('DELETE FROM shares WHERE id=?', match[1]); audit('share.revoke', match[1]); return json(res, 200, { ok: true }); }
    if (pathname === '/api/keys') {
      requireAuth(req, identity, true);
      if (method === 'GET') return json(res, 200, { items: store.all('SELECT id,label,prefix,scope,created_at,last_used FROM api_keys WHERE owner_id=? ORDER BY created_at DESC', uid) });
      if (method === 'POST') {
        const body = await jsonBody(req), label = textField(body.label, 'Kalit nomi', 50), scope = body.scope || 'read';
        need(['read', 'write'].includes(scope), 400, 'Ruxsat turi noto‘g‘ri.'); need(store.get('SELECT COUNT(*) n FROM api_keys WHERE owner_id=?', uid).n < 20, 400, 'Kalitlar limiti: 20.');
        const secret = `orb_${token()}`, id = randomUUID();
        store.run('INSERT INTO api_keys(id,label,token_hash,prefix,scope,created_at,owner_id) VALUES(?,?,?,?,?,?,?)', id, label, hash(secret), secret.slice(0, 12), scope, now(), uid); audit('key.create', label);
        return json(res, 201, { id, token: secret });
      }
    }
    match = /^\/api\/keys\/([a-f0-9-]{36})$/.exec(pathname);
    if (match && method === 'DELETE') { requireAuth(req, identity, true); need(store.get('SELECT id FROM api_keys WHERE id=? AND owner_id=?', match[1], uid), 404, 'Kalit topilmadi.'); store.run('DELETE FROM api_keys WHERE id=? AND owner_id=?', match[1], uid); audit('key.revoke', match[1]); return json(res, 200, { ok: true }); }
    if (pathname === '/api/activity' && method === 'GET') {
      const page = numeric(url.searchParams.get('page'), 1, 1, 1000000), limit = 30;
      return json(res, 200, { items: store.all('SELECT * FROM audit WHERE owner_id=? ORDER BY id DESC LIMIT ? OFFSET ?', uid, limit, (page - 1) * limit), total: store.get('SELECT COUNT(*) n FROM audit WHERE owner_id=?', uid).n, page });
    }
    throw new AppError(404, 'Manzil yoki amal topilmadi.');
  }
  const server = http.createServer({ maxHeaderSize: 16384, requestTimeout: 120000, headersTimeout: 20000, keepAliveTimeout: 5000 }, async (req, res) => {
    const began = performance.now();
    res.setHeader('X-Request-Id', randomUUID());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    res.on('finish', () => { metrics.requests++; if (res.statusCode >= 500) metrics.errors++; metrics.durations.push(Math.round((performance.now() - began) * 100) / 100); if (metrics.durations.length > 200) metrics.durations.shift(); });
    try { need(!closing, 503, 'Server to‘xtatilmoqda.'); await route(req, res); }
    catch (error) {
      if (res.headersSent || res.destroyed) { if (!res.writableEnded) res.destroy(); return; }
      const status = error.status || (error.code === 'ENOSPC' ? 507 : error.code === 'ERR_SQLITE_ERROR' && /locked|busy/i.test(error.message) ? 503 : 500);
      if (status === 500) console.error('Request failed:', error.code || error.name, error.message);
      if ([429, 503].includes(status)) res.setHeader('Retry-After', '2');
      json(res, status, { error: status === 500 ? 'Serverda xatolik. Qayta urinib ko‘ring.' : error.code === 'ENOSPC' ? 'Diskda bo‘sh joy tugadi.' : error.message, code: error.code || 'SERVER_ERROR' });
      req.resume();
    }
  });
  server.on('clientError', (_, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });
  const timer = setInterval(() => { uploads.cleanup().catch(e => console.error('Cleanup:', e.message)); for (const [key, value] of attempts) if (value.until < now()) attempts.delete(key); }, 10 * 60000); timer.unref();
  return { server, store, uploads, billing, payme, config,
    async listen(port = Number(process.env.PORT || 5000)) {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, config.host, resolve); });
      return `http://${config.host}:${server.address().port}`;
    },
    async close() {
      if (closing) return; closing = true; clearInterval(timer);
      if (server.listening) await new Promise(resolve => { server.close(resolve); server.closeIdleConnections(); });
      await uploads.drain(); store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); store.db.close(); await unlock();
    }
  };
}
