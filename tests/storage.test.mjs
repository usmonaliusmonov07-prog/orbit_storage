import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createApplication } from '../src/app.mjs';
import { CHUNK_SIZE } from '../src/core.mjs';

let app, base, directory, cookie='',csrf='',bucket,object,firstVersion;
const sha=b=>createHash('sha256').update(b).digest('hex');
const password='Orbit-Test-Password-2026';
async function request(url,{method='GET',body,headers={},anonymous=false}={}){
  const h={...(!anonymous&&cookie?{Cookie:cookie,'X-CSRF-Token':csrf}:{}),...headers};
  if(body!==undefined&&!Buffer.isBuffer(body)){h['Content-Type']='application/json';body=JSON.stringify(body);}
  const response=await fetch(base+url,{method,headers:h,body});
  if(!anonymous&&response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  const data=await response.json().catch(()=>null);if(data?.csrf&&!anonymous)csrf=data.csrf;
  return {status:response.status,data,headers:response.headers};
}
async function startUpload(key,buffer,bucketId=bucket.id){
  const result=await request('/api/uploads',{method:'POST',body:{bucket_id:bucketId,key,size:buffer.length,mime:'application/octet-stream',fingerprint:sha(key+sha(buffer))}});
  assert.equal(result.status,201,JSON.stringify(result.data));return result.data;
}
async function part(upload,n,buffer,checksum=sha(buffer)){
  return request(`/api/uploads/${upload.id}/parts/${n}`,{method:'PUT',body:buffer,headers:{'Content-Type':'application/octet-stream','X-Chunk-SHA256':checksum}});
}
async function finish(upload){
  let r=await request(`/api/uploads/${upload.id}/complete`,{method:'POST'});assert.equal(r.status,202,JSON.stringify(r.data));
  for(let i=0;i<200&&r.data.state==='completing';i++){await new Promise(resolve=>setTimeout(resolve,30));r=await request(`/api/uploads/${upload.id}`);}
  assert.equal(r.data.state,'complete',JSON.stringify(r.data));return r.data;
}
async function upload(key,buffer){const row=await startUpload(key,buffer);for(let n=0;n<Math.ceil(buffer.length/CHUNK_SIZE);n++){const r=await part(row,n,buffer.subarray(n*CHUNK_SIZE,(n+1)*CHUNK_SIZE));assert.equal(r.status,200,JSON.stringify(r.data));}return finish(row);}
before(async()=>{directory=await mkdtemp(path.join(tmpdir(),'orbit-tests-'));app=await createApplication({directory,quota:256*1024**2,maxFile:64*1024**2});base=await app.listen(0);});
after(async()=>{await app?.close();await rm(directory,{recursive:true,force:true});});

test('first setup, password hashing, authorization and CSRF protection',async()=>{
  assert.equal((await request('/api/session')).data.initialized,false);
  assert.equal((await request('/api/buckets')).status,401);
  const result=await request('/api/setup',{method:'POST',body:{username:'admin',password}});
  assert.equal(result.status,200);assert.ok(result.headers.get('set-cookie').includes('HttpOnly'));assert.ok(result.headers.get('set-cookie').includes('SameSite=Strict'));
  assert.equal(app.store.get('SELECT digest FROM users').digest.includes(password),false);
  assert.equal((await request('/api/setup',{method:'POST',body:{username:'second',password}})).status,409);
  assert.equal((await request('/api/buckets',{method:'POST',body:{name:'blocked'},headers:{'X-CSRF-Token':'wrong'}})).status,403);
  assert.equal((await request('/api/buckets',{method:'POST',body:{name:'blocked'},headers:{Origin:'https://evil.example'}})).status,403);
});
test('buckets validate names and reject duplicate names',async()=>{
  assert.equal((await request('/api/buckets',{method:'POST',body:{name:'../bad'}})).status,400);
  const result=await request('/api/buckets',{method:'POST',body:{name:'test-bucket',description:'Integration test'}});assert.equal(result.status,201);bucket=result.data;
  assert.equal((await request('/api/buckets',{method:'POST',body:{name:'test-bucket'}})).status,409);
});
test('chunk validation, idempotent retries, incomplete upload and full SHA-256 round trip',async()=>{
  const payload=Buffer.alloc(CHUNK_SIZE*2+12345,73);payload.write('Orbit integrity check');
  const row=await startUpload('folder/big file.bin',payload);
  assert.equal((await startUpload('folder/big file.bin',payload)).id,row.id);
  assert.equal((await part(row,0,payload.subarray(0,CHUNK_SIZE),'0'.repeat(64))).status,422);
  assert.equal((await request(`/api/uploads/${row.id}`)).data.parts.length,0);
  assert.equal((await part(row,0,payload.subarray(0,CHUNK_SIZE))).status,200);
  assert.equal((await part(row,0,payload.subarray(0,CHUNK_SIZE))).status,200);
  assert.equal((await request(`/api/uploads/${row.id}/complete`,{method:'POST'})).status,409);
  for(let i=1;i<3;i++)assert.equal((await part(row,i,payload.subarray(i*CHUNK_SIZE,(i+1)*CHUNK_SIZE))).status,200);
  const completed=await finish(row);object=completed.object_id;firstVersion=completed.version_id;
  const response=await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie}});
  assert.equal(response.status,200);assert.equal(sha(Buffer.from(await response.arrayBuffer())),sha(payload));
  assert.equal((await request(`/api/objects/${object}`)).data.sha256,sha(payload));
  assert.equal((await request(`/api/uploads/${row.id}/complete`,{method:'POST'})).data.version_id,firstVersion);
});
test('private downloads, HEAD, range requests, ETag and malformed ranges',async()=>{
  assert.equal((await fetch(base+`/api/objects/${object}/download`)).status,401);
  const head=await fetch(base+`/api/objects/${object}/download`,{method:'HEAD',headers:{Cookie:cookie}});assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),CHUNK_SIZE*2+12345);
  const partial=await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie,Range:'bytes=2-9'}});assert.equal(partial.status,206);assert.equal((await partial.arrayBuffer()).byteLength,8);
  const suffix=await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie,Range:'bytes=-10'}});assert.equal(suffix.status,206);assert.equal((await suffix.arrayBuffer()).byteLength,10);
  assert.equal((await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie,Range:'bytes=99999999-'}})).status,416);
  assert.equal((await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie,'If-None-Match':head.headers.get('etag')}})).status,304);
});
test('overwrite retains versions and older version can become current',async()=>{
  const second=await upload('folder/big file.bin',Buffer.from('Second version'));
  assert.equal(second.object_id,object);assert.notEqual(second.version_id,firstVersion);
  const detail=await request(`/api/objects/${object}`);assert.equal(detail.data.versions.length,2);assert.equal(detail.data.version_number,2);
  assert.equal((await request(`/api/objects/${object}/versions`,{method:'POST',body:{version_id:firstVersion}})).status,200);
  assert.equal((await request(`/api/objects/${object}`)).data.version_number,1);
});
test('share links pin versions, expire and are revocable',async()=>{
  const created=await request(`/api/objects/${object}/share`,{method:'POST',body:{hours:1}});assert.equal(created.status,201);
  const response=await fetch(base+created.data.path);assert.equal(response.status,200);assert.equal((await response.arrayBuffer()).byteLength,CHUNK_SIZE*2+12345);
  await upload('folder/big file.bin',Buffer.from('Third version'));
  const pinned=await fetch(base+created.data.path,{method:'HEAD'});assert.equal(Number(pinned.headers.get('content-length')),CHUNK_SIZE*2+12345);
  app.store.run('UPDATE shares SET expires_at=? WHERE id=?',Date.now()-100,created.data.id);
  assert.equal((await fetch(base+created.data.path)).status,404);
  const another=await request(`/api/objects/${object}/share`,{method:'POST',body:{hours:24}});
  await request(`/api/shares/${another.data.id}`,{method:'DELETE'});assert.equal((await fetch(base+another.data.path)).status,404);
});
test('trash revokes shares, restore preserves versions, nonempty bucket cannot be deleted',async()=>{
  const link=await request(`/api/objects/${object}/share`,{method:'POST',body:{hours:1}});
  await request(`/api/objects/${object}`,{method:'DELETE'});
  assert.equal((await fetch(base+link.data.path)).status,404);
  assert.equal((await request('/api/objects?trash=1')).data.items.length,1);
  assert.equal((await request(`/api/buckets/${bucket.id}`,{method:'DELETE'})).status,409);
  await request(`/api/objects/${object}/restore`,{method:'POST'});
  assert.equal((await request(`/api/objects/${object}`)).data.versions.length,3);
});
test('read-only API keys cannot mutate data or manage credentials',async()=>{
  const key=await request('/api/keys',{method:'POST',body:{label:'CI reader',scope:'read'}});assert.equal(key.status,201);
  const headers={Authorization:`Bearer ${key.data.token}`};
  assert.equal((await request('/api/buckets',{anonymous:true,headers})).status,200);
  assert.equal((await request('/api/buckets',{anonymous:true,headers,method:'POST',body:{name:'not-allowed'}})).status,403);
  assert.equal((await request('/api/keys',{anonymous:true,headers})).status,403);
  await request(`/api/keys/${key.data.id}`,{method:'DELETE'});
  assert.equal((await request('/api/buckets',{anonymous:true,headers})).status,401);
});
test('zero-byte files, Unicode names, search escaping, pagination and traversal protection',async()=>{
  const zero=await upload('O‘zbekcha/bo‘sh 100%.txt',Buffer.alloc(0));
  const response=await fetch(base+`/api/objects/${zero.object_id}/download`,{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.equal((await response.arrayBuffer()).byteLength,0);
  assert.ok(response.headers.get('content-disposition').includes("filename*=UTF-8''"));
  assert.equal((await request('/api/objects?q='+encodeURIComponent('%'))).data.total,1);
  assert.equal((await request('/api/objects?q='+encodeURIComponent("' OR 1=1 --"))).data.total,0);
  assert.equal((await request('/api/objects?limit=1')).data.items.length,1);
  assert.equal((await request('/api/objects?limit=1&page=2')).data.items.length,1);
  assert.equal((await request('/api/objects?sort=DROP')).status,400);
  assert.equal((await request('/api/uploads',{method:'POST',body:{bucket_id:bucket.id,key:'../../escape',size:1,fingerprint:'a'.repeat(64)}})).status,400);
  assert.equal((await fetch(base+'/src/app.mjs')).status,401);
});
test('upload size and quota reservations reject excessive requests',async()=>{
  assert.equal((await request('/api/uploads',{method:'POST',body:{bucket_id:bucket.id,key:'huge',size:65*1024**2,fingerprint:'b'.repeat(64)}})).status,400);
  const previous=app.config.quota;app.config.quota=app.store.used()+5;
  assert.equal((await request('/api/uploads',{method:'POST',body:{bucket_id:bucket.id,key:'over-quota',size:6,fingerprint:'c'.repeat(64)}})).status,507);app.config.quota=previous;
});
test('parallel upload and concurrent health requests remain responsive',async()=>{
  const latencies=[], baselineErrors=(await request('/api/system')).data.errors;
  const health=async()=>{for(let i=0;i<60;i++){const begin=performance.now();assert.equal((await request('/api/health',{anonymous:true})).status,200);latencies.push(performance.now()-begin);}};
  await Promise.all([upload('parallel-a.bin',Buffer.alloc(12*1024**2,11)),upload('parallel-b.bin',Buffer.alloc(12*1024**2,22)),health(),health()]);
  latencies.sort((a,b)=>a-b);console.log(`LOAD_CHECK: 2 x 12 MiB uploads + 120 health requests; health p95=${latencies[Math.floor(latencies.length*.95)].toFixed(1)}ms; max=${Math.max(...latencies).toFixed(1)}ms`);
  assert.equal((await request('/api/system')).data.errors,baselineErrors);
});
test('cancel removes pending upload and final purge removes all versions',async()=>{
  const pending=await startUpload('cancel-me.bin',Buffer.from('cancel'));
  assert.equal((await request(`/api/uploads/${pending.id}`,{method:'DELETE'})).status,200);
  assert.equal((await request(`/api/uploads/${pending.id}`)).status,404);
  const small=await upload('purge-me.bin',Buffer.from('delete'));
  assert.equal((await request(`/api/objects/${small.object_id}/purge`,{method:'DELETE'})).status,409);
  await request(`/api/objects/${small.object_id}`,{method:'DELETE'});
  assert.equal((await request(`/api/objects/${small.object_id}/purge`,{method:'DELETE'})).status,200);
  assert.equal((await request(`/api/objects/${small.object_id}`)).status,404);
});
test('corrupted on-disk chunk is rejected and can be re-uploaded',async()=>{
  const payload=Buffer.from('Recoverable data'),row=await startUpload('repaired.bin',payload);
  assert.equal((await part(row,0,payload)).status,200);
  await writeFile(path.join(directory,'parts',row.id,'0.part'),'corrupt');
  await request(`/api/uploads/${row.id}/complete`,{method:'POST'});
  let result;
  for(let i=0;i<100;i++){result=await request(`/api/uploads/${row.id}`);if(result.data.state!=='completing')break;await new Promise(r=>setTimeout(r,30));}
  assert.equal(result.data.state,'uploading');assert.equal(result.data.parts.length,0);
  assert.equal((await request('/api/objects?q=repaired.bin')).data.total,0);
  assert.equal((await part(row,0,payload)).status,200);assert.equal((await finish(row)).state,'complete');
});
test('restart persists data, sessions and incomplete chunks; upload resumes',async()=>{
  const payload=Buffer.alloc(CHUNK_SIZE+123,47),pending=await startUpload('restart.bin',payload);
  assert.equal((await part(pending,0,payload.subarray(0,CHUNK_SIZE))).status,200);
  app.store.run("UPDATE uploads SET state='completing' WHERE id=?",pending.id);
  await app.close();app=await createApplication({directory,quota:256*1024**2,maxFile:64*1024**2});base=await app.listen(0);
  assert.equal((await request('/api/session')).data.user.username,'admin');
  const status=await request(`/api/uploads/${pending.id}`);assert.equal(status.data.state,'uploading');assert.equal(status.data.parts.length,1);
  assert.equal((await part(pending,1,payload.subarray(CHUNK_SIZE))).status,200);const done=await finish(pending);
  const response=await fetch(base+`/api/objects/${done.object_id}/download`,{headers:{Cookie:cookie}});assert.equal(sha(Buffer.from(await response.arrayBuffer())),sha(payload));
});
test('password change invalidates other sessions and rejects the old password',async()=>{
  const savedCookie=cookie;
  const changed=await request('/api/password',{method:'POST',body:{current:password,password:'Changed-Strong-Password-2026'}});assert.equal(changed.status,200);
  assert.equal((await request('/api/buckets',{anonymous:true,headers:{Cookie:savedCookie}})).status,401);
  assert.equal((await request('/api/login',{method:'POST',body:{username:'admin',password}})).status,401);
  assert.equal((await request('/api/login',{method:'POST',body:{username:'admin',password:'Changed-Strong-Password-2026'}})).status,200);
});
test('static app sends restrictive CSP and health endpoint remains public',async()=>{
  const response=await fetch(base+'/');assert.equal(response.status,200);assert.ok(response.headers.get('content-security-policy').includes("script-src 'self'"));assert.ok((await response.text()).includes('Orbit Storage'));
  assert.equal((await request('/api/health',{anonymous:true})).data.ok,true);
});
