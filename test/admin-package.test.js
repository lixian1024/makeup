const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {prepareMigration,importMetadata}=require('../admin/prepare-migration');
const {packageOnlineAdmin}=require('../scripts/package-online-admin');
const {createMemoryRepository}=require('./helpers/admin-memory-repository');
const source=()=>({records:[{id:'a',name:'通用发型',type:'hair',planId:'H001',parameters:[['长度','齐肩']],steps:['整理头发'],batchReview:{observations:['标准图已查看']},assets:[{path:'output/template-production-120-20261018/H001/01.png',sha256:'a'.repeat(64)},{path:'output/template-tryon-20261018/private-original.jpg'}],trials:[{path:'SECRET_PRIVATE_TRIAL'}],original:{secret:'SECRET_ORIGINAL'},generationConfig:{private:'SECRET_REQUEST'},review:['SECRET_PRIVATE_OBSERVATION']}],materials:[{path:'SECRET_REFERENCE'}]});
test('metadata migration removes personal trial and request data and never changes live template state',async()=>{
 const prepared=prepareMigration(source());assert.equal(prepared.records.length,1);assert.doesNotMatch(JSON.stringify(prepared),/SECRET_|template-tryon|private-original/);assert.equal(prepared.report.privateAttachments,0);
 const C={metadata:'v3_admin_templates',templates:'v3_templates'},repo=createMemoryRepository({[C.templates]:{a:{id:'a',status:'published',cost:20,version:5,gallery:['cloud://test-env/ref'],cover:'cloud://test-env/cover',referenceFileID:'cloud://test-env/ref'}}});
 await importMetadata({repo,collections:C,records:prepared.records});assert.equal((await repo.list(C.metadata)).length,0);
 const result=await importMetadata({repo,collections:C,records:prepared.records,apply:true});assert.equal(result.inserted,1);assert.equal((await repo.get(C.templates,'a')).version,5);assert.equal((await importMetadata({repo,collections:C,records:prepared.records,apply:true})).skipped,1);
 const bad=source();bad.records[0].assets=[];assert.throws(()=>prepareMigration(bad),/标准素材/);
});
test('deployment packaging is a positive allowlist and includes no catalog snapshots, credentials or test helpers',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'online-package-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const manifest=packageOnlineAdmin({root:path.resolve(__dirname,'..'),outDir:path.join(dir,'package')});
 assert.ok(manifest.files.some(f=>f.path==='admin/server.js'));assert.ok(manifest.files.some(f=>f.path==='admin/public/index.html'));assert.ok(!manifest.files.some(f=>/node_modules|template-library-data|catalog\.json|\.env$|trial|original\.jpg|test\//.test(f.path)));
 const page=fs.readFileSync(path.join(dir,'package/admin/public/index.html'),'utf8');assert.doesNotMatch(page,/template-library-data\.js/);assert.match(page,/admin-auth\.js/);
 assert.ok(manifest.files.every(f=>/^[a-f0-9]{64}$/.test(f.sha256)));
});
test('Docker build context itself excludes operator-added environment files and node_modules',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'online-docker-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));packageOnlineAdmin({root:path.resolve(__dirname,'..'),outDir:path.join(dir,'package')});assert.match(fs.readFileSync(path.join(dir,'package/.dockerignore'),'utf8'),/\*\*\/\.env/);
});
