const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createStore}=require('../scripts/template-library-store');
const {createPublicationService}=require('../scripts/template-publication-service');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'admin-sync-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'data/template-library'),{recursive:true});
 const record={id:'hair1',revision:1,name:'发型',type:'hair',category:'短发',description:'',notes:'',tags:[],assets:[],source:{group:'batch',label:'生成素材'},publication:{status:'published',cost:20,version:6}};
 const file=path.join(root,'data/template-library/catalog.json');fs.writeFileSync(file,JSON.stringify({schemaVersion:1,revision:1,records:[record],materials:[],storage:{}}));
 const store=createStore({root,file,snapshotFile:path.join(root,'snapshot.js')});
 let row={id:'hair1',_id:'hair1',name:'发型',type:'hair',status:'published',cost:20,version:6,prompt:'保留本人五官',referenceFileID:'cloud://env/ref.png',cover:'cloud://env/cover.webp',gallery:['cloud://env/ref.png']};
 let writes=0,pending=false,lost=false,taskResult={status:'pending'};
 const cloud={list:async()=>[structuredClone(row)],get:async()=>structuredClone(row),update:async(id,version,changes)=>{
  writes++;if(row.version!==version)return {matched:0};
  const apply=()=>{row={...row,...changes,version:version+1};};
  if(pending){cloud.apply=apply;return {status:'pending',taskId:'task-test'};}apply();if(lost)throw Error('network');return {matched:1};
 },poll:async()=>taskResult};
 const service=createPublicationService({root,store,cloud});
 return {root,store,cloud,service,row:()=>row,setRow:r=>row={...row,...r},writes:()=>writes,pending:()=>pending=true,lost:()=>lost=true,success:()=>{cloud.apply();taskResult={status:'success'};}};
}
const body=(extra={})=>({revision:1,expectedCloudVersion:6,requestId:'11111111-1111-4111-8111-111111111111',changes:{status:'draft',cost:25},...extra});
test('status and price changes update cloud once, preserve generation configuration, and persist verified state',async t=>{
 const f=setup(t),r=await f.service.update('hair1',body());
 assert.equal(r.record.publication.status,'draft');assert.equal(r.record.publication.cost,25);assert.equal(r.record.publication.version,7);
 assert.equal(f.row().prompt,'保留本人五官');assert.equal(f.row().referenceFileID,'cloud://env/ref.png');
 assert.equal(f.store.get('hair1').publication.cost,25);
 await f.service.update('hair1',body());assert.equal(f.writes(),1);
});
test('invalid prices, arbitrary fields, stale revisions and cloud version conflicts never write',async t=>{
 const f=setup(t);
 for(const changes of [{cost:0},{cost:-1},{cost:1.5},{cost:'20'},{cost:Infinity},{status:'deleted'},{prompt:'replace'},{publication:{status:'published'}}]) await assert.rejects(f.service.update('hair1',body({changes})));
 await assert.rejects(f.service.update('hair1',body({revision:0})),/修改|刷新/);
 f.setRow({version:7});await assert.rejects(f.service.update('hair1',body()),/变化|刷新|版本/);assert.equal(f.writes(),0);
});
test('publishing requires complete standard cloud assets and never uploads personal files',async t=>{
 const f=setup(t);f.setRow({status:'draft',referenceFileID:''});
 await assert.rejects(f.service.update('hair1',body({changes:{status:'published',cost:20}})),/参考图|素材/);assert.equal(f.writes(),0);
});
test('cloud errors retain previous published state and never claim local-only success',async t=>{
 const f=setup(t);f.cloud.update=async()=>{throw Error('offline');};
 const r=await f.service.update('hair1',body());assert.equal(r.pending,true);assert.equal(f.store.get('hair1').publication.status,'published');
 assert.ok(r.message);assert.equal((await f.service.catalog()).syncOperations.length,1);
});
test('pending write survives service restart and explicit result checking never resubmits it',async t=>{
 const f=setup(t);f.pending();const r=await f.service.update('hair1',body());assert.equal(r.pending,true);assert.equal(f.store.get('hair1').publication.cost,20);
 const service=createPublicationService({root:f.root,store:f.store,cloud:f.cloud});
 assert.equal((await service.check(r.operationId)).pending,true);assert.equal(f.writes(),1);
 f.success();const done=await service.check(r.operationId);assert.equal(done.record.publication.cost,25);assert.equal(f.writes(),1);
});
test('a lost write receipt is reconciled by its operation marker without writing again',async t=>{
 const f=setup(t);f.lost();const r=await f.service.update('hair1',body());
 assert.equal(r.record.publication.status,'draft');await f.service.update('hair1',body());assert.equal(f.writes(),1);
});
test('live catalog reflects cloud changes and marks unavailable connection without inventing status',async t=>{
 const f=setup(t);f.setRow({status:'draft',cost:30,version:8});let c=await f.service.catalog();
 assert.equal(c.cloud.connected,true);assert.equal(c.records[0].publication.status,'draft');assert.equal(c.records[0].publication.cost,30);
 f.cloud.list=async()=>{throw Error('offline');};c=await f.service.catalog();assert.equal(c.cloud.connected,false);
});
test('concurrent confirmation checks commit the verified local revision once',async t=>{
 const f=setup(t);f.pending();const r=await f.service.update('hair1',body());f.success();
 await Promise.all([f.service.check(r.operationId),f.service.check(r.operationId)]);
 assert.equal(f.store.get('hair1').revision,2);assert.equal(f.writes(),1);
});
test('a confirmed newer cloud version releases an unknown operation as a conflict',async t=>{
 const f=setup(t);f.cloud.update=async()=>{f.setRow({version:7,lastAdminOperationId:'other-operation'});throw Error('receipt lost');};
 const r=await f.service.update('hair1',body());assert.equal(r.pending,true);
 await assert.rejects(f.service.check(r.operationId),/版本|变化|刷新/);
 assert.equal((await f.service.catalog()).syncOperations.length,0);
});
