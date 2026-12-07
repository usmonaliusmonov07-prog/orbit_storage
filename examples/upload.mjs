// Usage: node examples/upload.mjs ./example.txt my-bucket optional/folder/example.txt
// Set ORBIT_API_KEY to a write-enabled key from the UI. No extra packages required.
import { open, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [filename,bucketName,keyArg]=process.argv.slice(2);
const token=process.env.ORBIT_API_KEY, base=(process.env.ORBIT_URL||'http://127.0.0.1:5000').replace(/\/$/,'');
if(!filename||!bucketName||!token)throw new Error('Fayl, bucket nomi va ORBIT_API_KEY kerak. README_UZ.md ni o‘qing.');
async function api(url,method='GET',body,headers={}){
  const response=await fetch(base+url,{method,headers:{Authorization:`Bearer ${token}`,...(body&&!Buffer.isBuffer(body)?{'Content-Type':'application/json'}:{}),...headers},body:body&&!Buffer.isBuffer(body)?JSON.stringify(body):body,signal:AbortSignal.timeout(120000)});
  const data=await response.json();if(!response.ok)throw new Error(data.error);return data;
}
const info=await stat(filename), key=keyArg||path.basename(filename);
const fullHash=createHash('sha256');for await(const chunk of createReadStream(filename))fullHash.update(chunk);
const fingerprint=fullHash.digest('hex');
const buckets=await api('/api/buckets');
let bucket=buckets.items.find(b=>b.name===bucketName);
if(!bucket)bucket=await api('/api/buckets','POST',{name:bucketName});
let session=await api('/api/uploads','POST',{bucket_id:bucket.id,key,size:info.size,mime:'application/octet-stream',fingerprint});
const handle=await open(filename,'r');
try{
  if(session.state==='uploading'){
    for(let n=0;n<Math.ceil(info.size/session.chunk_size);n++){
      const length=Math.min(session.chunk_size,info.size-n*session.chunk_size),buffer=Buffer.alloc(length);
      let read=0;while(read<length){const r=await handle.read(buffer,read,length-read,n*session.chunk_size+read);if(!r.bytesRead)throw new Error('Fayl o‘qish paytida o‘zgardi.');read+=r.bytesRead;}
      const checksum=createHash('sha256').update(buffer).digest('hex');
      if(session.parts.find(p=>p.number===n)?.sha256!==checksum)await api(`/api/uploads/${session.id}/parts/${n}`,'PUT',buffer,{'Content-Type':'application/octet-stream','X-Chunk-SHA256':checksum});
      console.log(`Yuklandi: ${Math.round((n+1)*session.chunk_size/Math.max(1,info.size)*100)>100?100:Math.round((n+1)*session.chunk_size/Math.max(1,info.size)*100)}%`);
    }
    session=await api(`/api/uploads/${session.id}/complete`,'POST');
  }
  while(session.state==='completing'){await new Promise(r=>setTimeout(r,500));session=await api(`/api/uploads/${session.id}`);}
  if(session.state!=='complete')throw new Error(session.error||'Yuklash tugamadi.');
  const object=await api(`/api/objects/${session.object_id}`);
  if(object.sha256!==fingerprint)throw new Error('Fayl o‘qish paytida o‘zgargan: tekshiruv qiymati mos emas.');
  console.log(`Tayyor. Object ID: ${session.object_id}\nSHA-256: ${object.sha256}`);
}finally{await handle.close();}
