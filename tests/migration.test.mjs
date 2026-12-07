import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../src/app.mjs';
import { passwordHash, hash, token } from '../src/core.mjs';

test('v1 migration preserves existing administrator, bytes, keys, shares and restart ownership',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'orbit-v1-'));
  let app;
  try {
    await mkdir(path.join(directory,'blobs'));
    const db=new DatabaseSync(path.join(directory,'orbit.sqlite'));
    db.exec(await readFile(new URL('./fixtures/v1-schema.sql',import.meta.url),'utf8'));
    const password='Legacy-Administrator-2026',hashed=await passwordHash(password),time=Date.now(),bucket=randomUUID(),object=randomUUID(),version=randomUUID(),secret=token(),apiKey='orb_'+token();
    db.prepare('INSERT INTO users(id,username,salt,digest,created_at) VALUES(1,?,?,?,?)').run('legacy',hashed.salt,hashed.digest,time);
    db.prepare('INSERT INTO buckets(id,name,description,created_at) VALUES(?,?,?,?)').run(bucket,'old-bucket','Existing data',time);
    db.prepare('INSERT INTO objects(id,bucket_id,key,latest_version,created_at) VALUES(?,?,?,?,?)').run(object,bucket,'kept.txt',version,time);
    const bytes=Buffer.from('Original file content — saqlanishi kerak.');
    db.prepare('INSERT INTO versions(id,object_id,number,size,sha256,mime,created_at) VALUES(?,?,1,?,?,?,?)').run(version,object,bytes.length,hash(bytes),'text/plain',time);
    db.prepare('INSERT INTO shares(id,token_hash,version_id,expires_at,created_at) VALUES(?,?,?,?,?)').run(randomUUID(),hash(secret),version,time+3600000,time);
    db.prepare('INSERT INTO api_keys(id,label,token_hash,prefix,scope,created_at) VALUES(?,?,?,?,?,?)').run(randomUUID(),'legacy key',hash(apiKey),apiKey.slice(0,12),'read',time);
    db.prepare('INSERT INTO audit(action,target,created_at) VALUES(?,?,?)').run('object.upload','kept.txt',time);
    db.close();await writeFile(path.join(directory,'blobs',version),bytes);
    app=await createApplication({directory});let base=await app.listen(0);
    assert.equal(app.store.get('PRAGMA user_version').user_version,2);
    assert.equal(app.store.get('SELECT role FROM users').role,'admin');
    assert.equal(app.store.get('SELECT owner_id FROM buckets').owner_id,1);
    assert.equal(app.store.get('SELECT owner_id FROM api_keys').owner_id,1);
    assert.equal(app.store.get('SELECT owner_id FROM audit').owner_id,1);
    const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'legacy',password})});assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const file=await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie}});assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
    assert.equal((await fetch(base+`/s/${secret}`)).status,200);
    const keys=await fetch(base+'/api/objects',{headers:{Authorization:`Bearer ${apiKey}`}});assert.equal((await keys.json()).total,1);
    const newUser=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'new-user',password,full_name:'New User',email:'new@example.com',phone:'+998901234567',accept_terms:true,plan_id:'free'})});assert.equal(newUser.status,200);
    const newCookie=newUser.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await fetch(base+'/api/objects',{headers:{Cookie:newCookie}})).json()).total,0);
    await app.close();app=await createApplication({directory});base=await app.listen(0);
    assert.equal(app.store.get('SELECT owner_id FROM buckets').owner_id,1);
    assert.deepEqual(await readFile(path.join(directory,'blobs',version)),bytes);
    assert.equal((await fetch(base+`/api/objects/${object}/download`,{headers:{Cookie:cookie}})).status,200);
  } finally {await app?.close();await rm(directory,{recursive:true,force:true});}
});
