const test=require('node:test'),assert=require('node:assert/strict');
const {readConfig}=require('../admin/config');
const {createCloudRepository}=require('../admin/cloud-repository');
const valid={NODE_ENV:'production',ADMIN_ORIGIN:'https://admin.example.test',ADMIN_CLOUDBASE_ENV:'env-test',ADMIN_USERNAME:'owner',ADMIN_PASSWORD_HASH:'scrypt$16384$8$1$'+'a'.repeat(32)+'$'+'b'.repeat(128)};
test('online config fails closed and only accepts an explicit secure production origin',()=>{
 const c=readConfig(valid);assert.equal(c.host,'0.0.0.0');assert.equal(c.origin,valid.ADMIN_ORIGIN);assert.equal(c.collections.templates,'v3_templates');
 for(const change of [{ADMIN_ORIGIN:'http://admin.example.test'},{ADMIN_CLOUDBASE_ENV:''},{ADMIN_USERNAME:''},{ADMIN_PASSWORD_HASH:''},{ADMIN_ORIGIN:'https://admin.example.test/path'}])assert.throws(()=>readConfig({...valid,...change}));
 assert.throws(()=>readConfig({...valid,NODE_ENV:'development',ADMIN_ORIGIN:'http://example.test'}));
 assert.equal(readConfig({...valid,NODE_ENV:'development',ADMIN_ORIGIN:'http://127.0.0.1:8770'}).host,'127.0.0.1');
});
test('cloud repository normalizes reads, pages documents and runs transactional document writes',async()=>{
 const rows=Array.from({length:125},(_,n)=>({_id:String(n).padStart(3,'0'),n}));let skip=0,limit=100;
 const collection=()=>({doc:id=>({get:async()=>({data:rows.filter(x=>x._id===id)}),set:async data=>{rows.push({_id:id,...data});},remove:async()=>{}}),orderBy(){return this;},skip(n){skip=n;return this;},limit(n){limit=n;return this;},get:async()=>({data:rows.slice(skip,skip+limit)})});
 const db={collection,runTransaction:async fn=>fn({collection})};const repo=createCloudRepository({app:{database:()=>db}});
 assert.equal(await repo.get('a','missing'),null);assert.equal((await repo.get('a','001')).n,1);
 assert.equal((await repo.list('a',{offset:100})).length,25);
 assert.equal(await repo.transaction(async tx=>{await tx.set('a','new',{n:999});return (await tx.get('a','new')).n;}),999);
 const broken=createCloudRepository({app:{database:()=>({collection:()=>{throw Error('offline-secret');}})}});await assert.rejects(broken.get('a','b'),/offline-secret/);
});
test('SDK transaction callback results and business conflicts are returned without a result envelope',async()=>{
 const db={collection:()=>({}),runTransaction:async fn=>fn({collection:()=>({})})};const repo=createCloudRepository({app:{database:()=>db}});
 assert.deepEqual(await repo.transaction(async()=>({record:{id:'a'}})),{record:{id:'a'}});
 await assert.rejects(repo.transaction(async()=>{throw Object.assign(Error('business conflict'),{status:409});}),{status:409});
});
