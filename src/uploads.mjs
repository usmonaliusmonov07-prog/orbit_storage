import { randomUUID, createHash } from 'node:crypto';
import { mkdir, rename, unlink, rm, readdir, open } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { need, now, CHUNK_SIZE, validKey, freeDisk, AppError } from './core.mjs';

export class UploadManager {
  constructor(store, config, billing) { this.store = store; this.config = config; this.billing = billing; this.busy = new Set(); this.workers = new Map(); this.activeParts = 0; }
  get(id) { const row = this.store.get('SELECT * FROM uploads WHERE id=?', id); need(row, 404, 'Yuklash topilmadi.'); return row; }
  status(id) {
    const row = this.get(id);
    const parts = this.store.all('SELECT number,size,sha256 FROM parts WHERE upload_id=? ORDER BY number', id);
    return { ...row, chunk_size: CHUNK_SIZE, parts, received: parts.reduce((sum, p) => sum + p.size, 0) };
  }
  async init(body, userId) {
    const key = validKey(body.key);
    need(this.store.get('SELECT id FROM buckets WHERE id=? AND owner_id=?', body.bucket_id, userId), 404, 'Bucket topilmadi.');
    need(Number.isSafeInteger(body.size) && body.size >= 0 && body.size <= this.config.maxFile, 400, 'Fayl hajmi ruxsat etilgan chegaradan oshdi.');
    need(typeof body.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(body.fingerprint), 400, 'Fayl identifikatori noto‘g‘ri.');
    this.billing.checkQuota(userId);
    const old = this.store.get("SELECT id FROM uploads WHERE bucket_id=? AND key=? AND fingerprint=? AND size=? AND state IN ('uploading','completing') ORDER BY created_at DESC LIMIT 1", body.bucket_id, key, body.fingerprint, body.size);
    if (old) return this.status(old.id);
    const active = this.store.get("SELECT COUNT(*) n, COALESCE(SUM(size),0) reserved FROM uploads WHERE state IN ('uploading','completing')");
    need(active.n < 20, 429, '20 ta faol yuklash mavjud. Avval ularni tugating yoki bekor qiling.');
    this.billing.checkQuota(userId, body.size);
    const free = await freeDisk(this.config.directory);
    need(free > (active.reserved + body.size) * 2 + 64 * 1024 * 1024, 507, 'Diskda vaqtinchalik fayllar uchun yetarli joy yo‘q.');
    // Recheck after the asynchronous disk read, so simultaneous starts cannot oversubscribe the quota.
    const latest = this.store.get("SELECT COUNT(*) n, COALESCE(SUM(size),0) reserved FROM uploads WHERE state IN ('uploading','completing')");
    const resumed = this.store.get("SELECT id FROM uploads WHERE bucket_id=? AND key=? AND fingerprint=? AND size=? AND state IN ('uploading','completing') ORDER BY created_at DESC LIMIT 1", body.bucket_id, key, body.fingerprint, body.size);
    if (resumed) return this.status(resumed.id);
    need(latest.n < 20 && free > (latest.reserved + body.size) * 2 + 64 * 1024 * 1024, 507, 'Yuklash uchun joy band qilindi. Keyinroq urinib ko‘ring.');
    this.billing.checkQuota(userId, body.size);
    const id = randomUUID();
    const mime = typeof body.mime === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(body.mime) ? body.mime : 'application/octet-stream';
    this.store.run('INSERT INTO uploads(id,bucket_id,key,size,mime,fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', id, body.bucket_id, key, body.size, mime, body.fingerprint, now(), now());
    try { await mkdir(path.join(this.config.directory, 'parts', id), { recursive: true }); }
    catch (e) { this.store.run('DELETE FROM uploads WHERE id=?', id); throw e; }
    return this.status(id);
  }
  async putPart(req, id, number) {
    const row = this.get(id);
    need(row.state === 'uploading', 409, 'Yuklash birlashtirilmoqda yoki tugagan.');
    this.checkAccount(row);
    const count = Math.ceil(row.size / CHUNK_SIZE);
    need(Number.isSafeInteger(number) && number >= 0 && number < count, 400, 'Bo‘lak raqami noto‘g‘ri.');
    const expected = Math.min(CHUNK_SIZE, row.size - number * CHUNK_SIZE);
    need(Number(req.headers['content-length']) === expected, 400, 'Bo‘lak hajmi mos emas.');
    const checksum = req.headers['x-chunk-sha256'];
    need(typeof checksum === 'string' && /^[a-f0-9]{64}$/.test(checksum), 400, 'Bo‘lak SHA-256 qiymati kerak.');
    const lock = `${id}:${number}`;
    need(!this.busy.has(lock) && this.activeParts < 6, 429, 'Server band. Birozdan keyin qayta urinib ko‘ring.');
    this.busy.add(lock); this.activeParts++;
    const parent = path.join(this.config.directory, 'parts', id);
    const temp = path.join(parent, `${number}-${randomUUID()}.tmp`);
    let bytes = 0; const digest = createHash('sha256');
    try {
      await mkdir(parent, { recursive: true });
      const meter = new Transform({ transform(chunk, _, callback) {
        bytes += chunk.length;
        if (bytes > expected) return callback(new AppError(413, 'Bo‘lak juda katta.'));
        digest.update(chunk); callback(null, chunk);
      }});
      await pipeline(req, meter, createWriteStream(temp, { flags: 'wx', highWaterMark: 256 * 1024 }));
      need(bytes === expected && digest.digest('hex') === checksum, 422, 'Bo‘lak shikastlangan. Qayta yuklang.');
      const handle = await open(temp, 'r+'); await handle.sync(); await handle.close();
      await rename(temp, path.join(parent, `${number}.part`));
      this.store.run('INSERT INTO parts(upload_id,number,size,sha256) VALUES(?,?,?,?) ON CONFLICT(upload_id,number) DO UPDATE SET size=excluded.size,sha256=excluded.sha256', id, number, bytes, checksum);
      this.store.run('UPDATE uploads SET updated_at=?,error=NULL WHERE id=?', now(), id);
      return { number, size: bytes, sha256: checksum };
    } finally { this.busy.delete(lock); this.activeParts--; await unlink(temp).catch(() => {}); }
  }
  checkAccount(row) {
    const bucket = this.store.get('SELECT owner_id FROM buckets WHERE id=?', row.bucket_id);
    need(bucket, 404, 'Bucket topilmadi.');
    this.billing.checkQuota(bucket.owner_id);
    return bucket.owner_id;
  }
  complete(id) {
    const row = this.get(id);
    if (row.state === 'complete' || row.state === 'completing') return this.status(id);
    const ownerId = this.checkAccount(row);
    need(![...this.busy].some(x => x.startsWith(`${id}:`)), 409, 'Bo‘laklar hali yuklanmoqda.');
    need(this.workers.size < 2, 429, 'Server fayllarni birlashtirmoqda. Qayta urinib ko‘ring.');
    const parts = this.store.all('SELECT number,size,sha256 FROM parts WHERE upload_id=? ORDER BY number', id);
    need(parts.length === Math.ceil(row.size / CHUNK_SIZE) && parts.reduce((s, x) => s + x.size, 0) === row.size && parts.every((x, i) => x.number === i), 409, 'Faylning barcha bo‘laklari hali kelmagan.');
    const versionId = randomUUID();
    this.store.run("UPDATE uploads SET state='completing',error=NULL,updated_at=? WHERE id=?", now(), id);
    const worker = new Worker(new URL('./assemble-worker.mjs', import.meta.url), { workerData: { directory: this.config.directory, uploadId: id, versionId, parts, size: row.size } });
    const promise = new Promise(resolve => {
      let finished = false;
      const finish = async result => {
        if (finished) return; finished = true;
        try {
          if (!result.ok) throw new Error(result.error);
          this.store.tx(() => {
            this.checkAccount(row);
            let object = this.store.get('SELECT id FROM objects WHERE bucket_id=? AND key=?', row.bucket_id, row.key);
            if (!object) {
              object = { id: randomUUID() };
              this.store.run('INSERT INTO objects(id,bucket_id,key,created_at) VALUES(?,?,?,?)', object.id, row.bucket_id, row.key, now());
            }
            const number = this.store.get('SELECT COALESCE(MAX(number),0)+1 n FROM versions WHERE object_id=?', object.id).n;
            this.store.run('INSERT INTO versions(id,object_id,number,size,sha256,mime,created_at) VALUES(?,?,?,?,?,?,?)', versionId, object.id, number, row.size, result.sha256, row.mime, now());
            this.store.run('UPDATE objects SET latest_version=?,deleted_at=NULL WHERE id=?', versionId, object.id);
            this.store.run("UPDATE uploads SET state='complete',object_id=?,version_id=?,updated_at=? WHERE id=?", object.id, versionId, now(), id);
            this.store.audit('object.upload', row.key, `${row.size} bayt · v${number}`, ownerId);
          });
          await rm(path.join(this.config.directory, 'parts', id), { recursive: true, force: true });
          this.store.run('DELETE FROM parts WHERE upload_id=?', id);
        } catch (error) {
          const committed = this.store.get('SELECT id FROM versions WHERE id=?', versionId);
          if (!committed) {
            if (Number.isInteger(result.badPart)) {
              this.store.run('DELETE FROM parts WHERE upload_id=? AND number=?', id, result.badPart);
              await unlink(path.join(this.config.directory, 'parts', id, `${result.badPart}.part`)).catch(() => {});
            }
            await unlink(path.join(this.config.directory, 'blobs', versionId)).catch(() => {});
            this.store.run("UPDATE uploads SET state='uploading',error=?,updated_at=? WHERE id=?", error.status === 507 ? error.message : error.message === 'ENOSPC' ? 'Diskda bo‘sh joy tugadi.' : 'Birlashtirish yakunlanmadi. Faylni qayta tanlab davom ettiring.', now(), id);
          }
        } finally { this.workers.delete(id); resolve(); }
      };
      worker.once('message', finish);
      worker.once('error', e => finish({ ok: false, error: e.message }));
      worker.once('exit', code => { if (!finished) finish({ ok: false, error: `Worker exit ${code}` }); });
    });
    this.workers.set(id, { worker, promise });
    return this.status(id);
  }
  async cancel(id) {
    const row = this.get(id);
    need(row.state !== 'completing' && ![...this.busy].some(x => x.startsWith(`${id}:`)), 409, 'Faol bo‘lak yoki birlashtirish tugashini kuting.');
    need(row.state !== 'complete', 409, 'Fayl saqlandi. Uni obyektlar sahifasidan o‘chiring.');
    this.store.run('DELETE FROM uploads WHERE id=?', id);
    await rm(path.join(this.config.directory, 'parts', id), { recursive: true, force: true });
  }
  async recover() {
    await mkdir(path.join(this.config.directory, 'blobs'), { recursive: true });
    await mkdir(path.join(this.config.directory, 'parts'), { recursive: true });
    this.store.run("UPDATE uploads SET state='uploading',error='Server qayta ishga tushdi. Davom ettirish mumkin.' WHERE state='completing'");
    for (const name of await readdir(path.join(this.config.directory, 'blobs'))) {
      if (/^[a-f0-9-]{36}(\.tmp)?$/.test(name) && !this.store.get('SELECT id FROM versions WHERE id=?', name)) await unlink(path.join(this.config.directory, 'blobs', name)).catch(() => {});
    }
    for (const dir of await readdir(path.join(this.config.directory, 'parts'), { withFileTypes: true })) {
      if (!dir.isDirectory() || !/^[a-f0-9-]{36}$/.test(dir.name)) continue;
      const parent = path.join(this.config.directory, 'parts', dir.name);
      if (!this.store.get('SELECT id FROM uploads WHERE id=?', dir.name)) { await rm(parent, { recursive: true, force: true }); continue; }
      for (const file of await readdir(parent)) if (file.endsWith('.tmp')) await unlink(path.join(parent, file)).catch(() => {});
    }
    await this.cleanup();
  }
  async cleanup() {
    const cutoff = now() - 24 * 60 * 60 * 1000;
    for (const row of this.store.all("SELECT id FROM uploads WHERE state='uploading' AND updated_at<?", cutoff)) {
      if (![...this.busy].some(x => x.startsWith(`${row.id}:`))) await this.cancel(row.id);
    }
    this.store.run("DELETE FROM uploads WHERE state='complete' AND updated_at<?", cutoff);
    this.store.run('DELETE FROM sessions WHERE expires_at<?', now());
    this.store.run('DELETE FROM shares WHERE expires_at<?', now() - 7 * 24 * 3600000);
  }
  async drain() { await Promise.all([...this.workers.values()].map(x => x.promise)); }
}
