import { DatabaseSync } from 'node:sqlite';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { acquireLock } from '../src/core.mjs';
try { process.loadEnvFile('.env'); } catch(e) { if(e.code!=='ENOENT')throw e; }
const directory=path.resolve(process.env.DATA_DIR||'storage');
const unlock=await acquireLock(directory);
let db,failed=0,checked=0;
try{
  db=new DatabaseSync(path.join(directory,'orbit.sqlite'),{readOnly:true});
  const integrity=db.prepare('PRAGMA integrity_check').all();
  if(integrity.length!==1||Object.values(integrity[0])[0]!=='ok'){failed++;console.error('SQLite integrity check failed:',integrity);}
  for(const version of db.prepare('SELECT id,size,sha256 FROM versions').iterate()){
    try{
      const hash=createHash('sha256');let bytes=0;
      for await(const chunk of createReadStream(path.join(directory,'blobs',version.id))){hash.update(chunk);bytes+=chunk.length;}
      if(bytes!==version.size||hash.digest('hex')!==version.sha256)throw new Error('Hajm yoki SHA-256 mos emas.');
      checked++;
    }catch(error){failed++;console.error('Tekshiruv xatosi:',version.id,error.message);}
  }
  console.log(`Natija: ${checked} ta versiya tekshirildi, ${failed} ta xato. Hech qanday fayl o‘zgartirilmadi.`);
  if(failed)process.exitCode=1;
}finally{db?.close();await unlock();}
