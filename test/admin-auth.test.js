const test=require('node:test'),assert=require('node:assert/strict');
const {createMemoryRepository}=require('./helpers/admin-memory-repository');
const {hashPassword,verifyPassword}=require('../admin/password');
const {createAuthService}=require('../admin/auth-service');
const {readConfig}=require('../admin/config');
const PASSWORD='isolated-test-password-123';
async function setup(){let time=1000000;const config=readConfig({NODE_ENV:'development',ADMIN_ORIGIN:'http://127.0.0.1:8770',ADMIN_CLOUDBASE_ENV:'test-env',ADMIN_USERNAME:'owner',ADMIN_PASSWORD_HASH:await hashPassword(PASSWORD)});const repo=createMemoryRepository();const auth=createAuthService({repo,config,now:()=>time});return {repo,config,auth,now:()=>time,advance:n=>time+=n,login:(extra={})=>auth.login({username:'owner',password:PASSWORD,address:'127.0.0.1',...extra})};}
test('scrypt verifier salts passwords and rejects malformed hashes without weakening work factor',async()=>{
 const a=await hashPassword(PASSWORD),b=await hashPassword(PASSWORD);assert.notEqual(a,b);assert.equal(await verifyPassword(PASSWORD,a),true);assert.equal(await verifyPassword('wrong',a),false);assert.equal(await verifyPassword(PASSWORD,a.replace('16384','999999999')),false);await assert.rejects(hashPassword('short'));
});
test('opaque sessions are private, expire after eight hours and are revoked on logout',async()=>{
 const f=await setup(),r=await f.login();assert.match(r.token,/^[a-f0-9]{64}$/);assert.equal(r.session.expiresAt,f.now()+8*3600000);
 assert.equal((await f.auth.authenticate(r.token)).username,'owner');const serialized=JSON.stringify(f.repo.dump());assert.ok(!serialized.includes(r.token)&&!serialized.includes(PASSWORD));
 await assert.rejects(f.auth.authenticate('forged'),{status:401});await assert.rejects(f.auth.logout(r.token,'forged'),{status:403});await f.auth.logout(r.token,r.session.csrfToken);await assert.rejects(f.auth.authenticate(r.token),{status:401});
 const next=await f.login();f.advance(8*3600000);await assert.rejects(f.auth.authenticate(next.token),{status:401});
});
test('password rotation invalidates previously issued sessions',async()=>{
 const f=await setup(),r=await f.login();const config={...f.config,passwordHash:await hashPassword('replacement-password-123')};const other=createAuthService({repo:f.repo,config,now:f.now});await assert.rejects(other.authenticate(r.token),{status:401});
});
test('shared login limits reserve concurrent attempts and recover after fifteen minutes',async()=>{
 const f=await setup(),other=createAuthService({repo:f.repo,config:f.config,now:f.now});
 const results=await Promise.allSettled(Array.from({length:6},(_,i)=>(i%2?f.auth:other).login({username:'owner',password:'invalid-password',address:'same-source'})));
 assert.equal(results.filter(r=>r.reason?.status===401).length,5);assert.equal(results.filter(r=>r.reason?.status===429).length,1);await assert.rejects(f.login(),{status:429});f.advance(900000);assert.ok((await f.login()).token);
});
test('unknown user and wrong password return the same error and database failures never authenticate',async()=>{
 const f=await setup();let messages=[];for(const values of [{username:'unknown'},{password:'wrong-password'}])try{await f.login(values);}catch(e){messages.push(e.message);}assert.equal(messages[0],messages[1]);
 f.repo.transaction=async()=>{throw Error('database unavailable');};await assert.rejects(f.login(),/database unavailable/);
});
