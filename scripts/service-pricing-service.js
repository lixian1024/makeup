const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const active=op=>['submitting','pending','unknown'].includes(op.state);
function validate(pricing){
 if(!pricing||typeof pricing!=='object'||Array.isArray(pricing)||Object.keys(pricing).length!==2||!['diagnosis','problem'].every(k=>Object.hasOwn(pricing,k)))fail('仅可修改面部分析和妆后点评的服务定价');
 for(const cost of Object.values(pricing))if(!Number.isSafeInteger(cost)||cost<1||cost>100000)fail('积分价格须为 1—100000 的整数');
 return {diagnosis:pricing.diagnosis,problem:pricing.problem};
}
function createPricingService({root,cloud}){
 const dir=path.join(root,'data/service-pricing/operations');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const file=id=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))fail('同步编号无效');return path.join(dir,id+'.json');};
 const read=id=>fs.existsSync(file(id))?JSON.parse(fs.readFileSync(file(id),'utf8')):null;
 const operations=()=>fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')));
 const write=op=>{const target=file(op.id);fs.writeFileSync(target+'.tmp',JSON.stringify(op)+'\n',{mode:0o600});fs.renameSync(target+'.tmp',target);};
 const pending=op=>({pending:true,operationId:op.id,message:'修改尚待确认，请在微信开发者工具确认后检查同步结果；当前价格保持不变'});
 const expose=row=>row?{pricing:validate(row.pricing),version:row.version,updatedAt:row.updatedAt,configured:true}:{pricing:{diagnosis:60,problem:20},version:0,configured:false};
 let chain=Promise.resolve();
 async function locked(fn){const next=chain.catch(()=>{}).then(fn);chain=next;return next;}
 async function complete(op,row){
  if(row?.lastAdminOperationId!==op.id)return null;
  if(row.version!==op.expectedVersion+1||JSON.stringify(validate(row.pricing))!==JSON.stringify(op.pricing))fail('云端定价已变化，请刷新核对',409);
  op.state='completed';op.completedAt=new Date().toISOString();write(op);return expose(row);
 }
 async function check(id){
  const op=read(id);if(!op)fail('同步记录不存在',404);
  if(op.state==='completed')return expose(await cloud.getPricing());
  if(op.state==='failed')fail(op.message||'此次同步未完成，请刷新定价',409);
  let row=await cloud.getPricing(),done=await complete(op,row);if(done)return done;
  if(op.taskId){const task=await cloud.poll(op.taskId);if(task.status==='pending')return pending(op);if(task.status!=='success'){op.state='failed';op.message='此次同步已取消或失败，请刷新后再修改';write(op);fail(op.message,409);}
   row=await cloud.getPricing();done=await complete(op,row);if(done)return done;
   op.state='failed';op.message='云端版本冲突，此次修改未生效，请刷新后再修改';write(op);fail(op.message,409);
  }
  if((row?.version||0)>op.expectedVersion){op.state='failed';op.message='云端版本已变化，请刷新后核对';write(op);fail(op.message,409);}
  return pending(op);
 }
 return {
  async get(){const data=expose(await cloud.getPricing());const op=operations().find(active);return {...data,...(op?{pending:pending(op)}:{})};},
  async update(body){return locked(async()=>{
   if(!body||typeof body!=='object'||Array.isArray(body))fail('定价资料格式不正确');
   const {requestId,expectedVersion}=body;file(requestId);const pricing=validate(body.pricing);
   if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0)fail('请刷新云端定价版本后再保存',409);
   const fingerprint=crypto.createHash('sha256').update(JSON.stringify({expectedVersion,pricing})).digest('hex');
   const old=read(requestId);if(old){if(old.fingerprint!==fingerprint)fail('同一同步编号不能提交不同价格',409);return check(requestId);}
   if(operations().some(active))fail('服务定价有修改待确认，请先检查同步结果',409);
   const row=await cloud.getPricing();if((row?.version||0)!==expectedVersion)fail('云端定价版本已变化，请刷新后再保存',409);
   const op={id:requestId,pricing,expectedVersion,fingerprint,state:'submitting',createdAt:new Date().toISOString()};write(op);
   try{
    const result=await cloud.updatePricing(expectedVersion,{pricing,lastAdminOperationId:requestId,updatedAt:Date.now()});
    if(result.status==='pending'){op.state='pending';op.taskId=result.taskId;write(op);return pending(op);}
    if(result.matched===0){op.state='failed';op.message='云端定价版本已变化，请刷新后再保存';write(op);fail(op.message,409);}
    const done=await complete(op,await cloud.getPricing());if(done)return done;
   }catch(error){if(op.state==='failed')throw error;try{const done=await complete(op,await cloud.getPricing());if(done)return done;}catch(_){} if(error.notExecuted){op.state='failed';op.message=error.message;write(op);throw error;} }
   op.state='unknown';write(op);return pending(op);
  });},
  async check(id){return locked(()=>check(id));},
 };
}
module.exports={createPricingService};
