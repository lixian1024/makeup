const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {Readable,Writable}=require('node:stream');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'service-pricing-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let row={version:1,pricing:{diagnosis:60,problem:20}},writes=0,apply,pending=false,lost=false;
 const cloud={getPricing:async()=>structuredClone(row),updatePricing:async(version,fields)=>{
  writes++;if(row.version!==version)return {matched:0};
  apply=()=>{row={...fields,version:version+1};};
  if(pending)return {status:'pending',taskId:'pricing-task'};
  apply();if(lost)throw Error('network');return {matched:1};
 },poll:async()=>({status:pending?'pending':'success'})};
 const create=()=>require('../scripts/service-pricing-service').createPricingService({root,cloud});
 return {cloud,create,row:()=>row,setRow:r=>row=r,writes:()=>writes,pending:()=>pending=true,lost:()=>lost=true,confirm:()=>{apply();pending=false;}};
}
const body=(extra={})=>({requestId:crypto.randomUUID(),expectedVersion:1,pricing:{diagnosis:65,problem:25},...extra});
test('service price saves are verified, versioned and idempotent across restarts',async t=>{
 const f=setup(t),s=f.create(),b=body();
 assert.equal((await s.get()).version,1);
 const saved=await s.update(b);assert.deepEqual(saved.pricing,{diagnosis:65,problem:25});assert.equal(saved.version,2);
 await f.create().update(b);assert.equal(f.writes(),1);
 await assert.rejects(s.update(body()),/版本|刷新/);
});
test('invalid prices, arbitrary services and stale versions never reach cloud writes',async t=>{
 const f=setup(t),s=f.create();
 for(const pricing of [{diagnosis:60,problem:0},{diagnosis:60,problem:1.5},{diagnosis:60,problem:'20'},{diagnosis:60,problem:100001},{diagnosis:60},{diagnosis:60,problem:20,hair:1}])await assert.rejects(s.update(body({pricing})),/积分|定价|服务/);
 await assert.rejects(s.update(body({expectedVersion:0})),/版本|刷新/);assert.equal(f.writes(),0);
});
test('pending pricing survives restart and checks never resubmit or claim success early',async t=>{
 const f=setup(t);f.pending();const s=f.create(),b=body(),r=await s.update(b);
 assert.equal(r.pending,true);assert.deepEqual((await s.get()).pricing,{diagnosis:60,problem:20});
 assert.equal((await f.create().get()).pending.operationId,r.operationId);
 await assert.rejects(s.update(body()),/待确认|核对/);
 assert.equal((await s.check(r.operationId)).pending,true);assert.equal(f.writes(),1);
 f.confirm();const saved=await f.create().check(r.operationId);assert.equal(saved.pricing.problem,25);assert.equal(f.writes(),1);
});
test('lost receipts reconcile using the operation marker and read failures never fabricate default prices',async t=>{
 const f=setup(t);f.lost();const s=f.create();assert.equal((await s.update(body())).pricing.problem,25);assert.equal(f.writes(),1);
 f.cloud.getPricing=async()=>{throw Error('offline');};await assert.rejects(s.get(),/offline/);
});
test('a confirmed non-executed write does not permanently lock pricing edits',async t=>{
 const f=setup(t),s=f.create();const update=f.cloud.updatePricing;
 f.cloud.updatePricing=async()=>{throw Object.assign(Error('授权未完成'),{notExecuted:true});};
 await assert.rejects(s.update(body()),/授权/);assert.equal((await s.get()).pending,undefined);
 f.cloud.updatePricing=update;assert.equal((await s.update(body())).pricing.problem,25);
});
test('an absent pricing document can be initialized once with the approved release prices',async t=>{
 const f=setup(t);f.setRow(null);f.cloud.updatePricing=async(version,fields)=>{assert.equal(version,0);f.setRow({...fields,version:1});return {matched:1};};
 const s=f.create();assert.equal((await s.get()).version,0);
 const saved=await s.update(body({expectedVersion:0,pricing:{diagnosis:60,problem:20}}));assert.equal(saved.version,1);assert.deepEqual(saved.pricing,{diagnosis:60,problem:20});
});
async function request(handler,url,method='GET',body,extra={}){
 const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);Object.assign(req,{url,method,headers:{host:'127.0.0.1:8767',origin:'http://127.0.0.1:8767','content-type':'application/json','x-template-library':'local-admin',...extra}});
 let text='';const res=new Writable({write(c,e,done){text+=c;done();}});res.writeHead=status=>res.statusCode=status;await handler(req,res);return {status:res.statusCode,data:JSON.parse(text)};
}
test('pricing API enforces the existing local admin boundary and returns actual cloud values',async t=>{
 const f=setup(t),pricing=f.create(),handler=require('../scripts/template-library-server').createHandler({root:'/tmp',store:{},pricing});
 assert.equal((await request(handler,'/api/service-pricing')).data.pricing.problem,20);
 assert.equal((await request(handler,'/api/service-pricing','PATCH',body(),{origin:'https://evil.test'})).status,403);
 assert.equal((await request(handler,'/api/service-pricing','PATCH',body(),{'x-template-library':''})).status,403);
 const r=await request(handler,'/api/service-pricing','PATCH',body());assert.equal(r.status,200);assert.equal(r.data.pricing.problem,25);
 assert.equal((await request(handler,'/api/service-pricing')).data.version,2);
});
