import { parentPort, workerData } from 'node:worker_threads';
import { createReadStream } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const { directory, uploadId, versionId, parts, size } = workerData;
const temp = path.join(directory, 'blobs', `${versionId}.tmp`);
const destination = path.join(directory, 'blobs', versionId);
let handle, badPart;
try {
  handle = await open(temp, 'wx');
  const fullHash = createHash('sha256'); let total = 0;
  for (const part of parts) {
    badPart = part.number;
    const chunkHash = createHash('sha256'); let count = 0;
    for await (const buffer of createReadStream(path.join(directory, 'parts', uploadId, `${part.number}.part`), { highWaterMark: 1024 * 1024 })) {
      fullHash.update(buffer); chunkHash.update(buffer); count += buffer.length; total += buffer.length;
      let written = 0;
      while (written < buffer.length) {
        const result = await handle.write(buffer, written, buffer.length - written); written += result.bytesWritten;
      }
    }
    if (count !== part.size || chunkHash.digest('hex') !== part.sha256) throw new Error('CHUNK_CORRUPT');
  }
  badPart = undefined;
  if (total !== size) throw new Error('SIZE_MISMATCH');
  await handle.sync(); await handle.close(); handle = null;
  await rename(temp, destination);
  parentPort.postMessage({ ok: true, sha256: fullHash.digest('hex') });
} catch (error) {
  if (handle) await handle.close().catch(() => {});
  await unlink(temp).catch(() => {});
  parentPort.postMessage({ ok: false, error: error.code || error.message, badPart: ['ENOENT','CHUNK_CORRUPT'].includes(error.code || error.message) ? badPart : undefined });
}
