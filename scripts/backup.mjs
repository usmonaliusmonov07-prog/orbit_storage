import path from 'node:path';
import { mkdir, cp, access, writeFile } from 'node:fs/promises';
import { acquireLock } from '../src/core.mjs';
try { process.loadEnvFile('.env'); } catch(e) { if(e.code!=='ENOENT')throw e; }
const arg=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
const source=path.resolve(arg('--data')||process.env.DATA_DIR||'storage');
const parent=path.resolve(arg('--output')||'backups');
const destination=path.join(parent,'orbit-'+new Date().toISOString().replace(/[:.]/g,'-'));
const relative=path.relative(source,destination);
if(!relative||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw new Error('Zaxira manzili storage papkasining ichida bo‘lmasin.');
await access(path.join(source,'orbit.sqlite'));
const unlock=await acquireLock(source);
try{
  await mkdir(parent,{recursive:true});
  await cp(source,destination,{recursive:true,errorOnExist:true,force:false,filter:p=>path.basename(p)!=='server.lock'});
  await writeFile(path.join(destination,'BACKUP_INFO.txt'),`Orbit Storage backup\nCreated UTC: ${new Date().toISOString()}\nSource: ${source}\nServer was stopped and storage was locked during the copy.\nRestore instructions: README_UZ.md\n`);
  console.log('Zaxira nusxa tayyor: '+destination);
}finally{await unlock();}
