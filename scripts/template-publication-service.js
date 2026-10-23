const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const liveKeys=['name','type','category','description','tags','requirements'];
const pendingStates=['submitting','pending','unknown'];
function mergeRemote(record,row){
 if(!row)return {...record,publication:{...record.publication,status:'missing',verifiedAt:new Date().toISOString()}};
 return {...record,...Object.fromEntries(liveKeys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),publication:{id:record.id,environment:'cloud1-4g75ul4l969bdf97',status:row.status,cost:row.cost,version:row.version,verifiedAt:new Date().toISOString()}};
}
function createPublicationService({root,store,cloud}){
 const dir=path.join(root,'data/template-library/sync-operations');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const locks=new Map();
 const opFile=id=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))fail('同步编号无效');return path.join(dir,id+'.json');};
 const read=id=>{const file=opFile(id);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;};
 function write(op){const file=opFile(op.id);fs.writeFileSync(file+'.tmp',JSON.stringify(op)+'\n',{mode:0o600});fs.renameSync(file+'.tmp',file);}
 const operations=()=>fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')));
 const pending=op=>({pending:true,operationId:op.id,templateId:op.templateId,message:op.state==='pending'?'请在微信开发者工具确认本次修改，然后检查同步结果':'云端结果尚待核对，请检查同步结果；不会重复提交修改'});
 async function complete(op,row){
  if(row?.lastAdminOperationId!==op.id||row.version!==op.expectedVersion+1||Object.entries(op.fields).some(([k,v])=>JSON.stringify(row[k])!==JSON.stringify(v)))fail('云端模板已变化，请刷新后核对',409);
  let record,warning='';try{record=store.commitSynced(op.templateId,op.changes,row,new Date().toISOString());}
  catch(_){record=mergeRemote(store.get(op.templateId),row);warning='云端已同步，本地快照保存失败；请刷新资料核对';}
  op.state='completed';op.record=record;op.warning=warning;op.completedAt=new Date().toISOString();write(op);
  return {record,warning};
 }
 async function reconcile(op){
  const row=await cloud.get(op.templateId);
  if(row?.lastAdminOperationId===op.id)return complete(op,row);
  return null;
 }
 async function checkLocked(id){
  const op=read(id);if(!op)fail('同步记录不存在',404);
  if(op.state==='completed')return {record:mergeRemote(store.get(op.templateId),await cloud.get(op.templateId)),warning:op.warning};
  if(op.state==='failed')fail(op.message||'本次同步未执行，请刷新后重新操作',409);
  if(op.taskId){const r=await cloud.poll(op.taskId);if(r.status==='pending')return pending(op);if(r.status!=='success'){op.state='failed';op.message='本次同步已取消或失败，云端未确认修改；请刷新核对';write(op);fail(op.message,409);}}
  const result=await reconcile(op);if(result)return result;
  const current=await cloud.get(op.templateId);
  if(!current || current.version>op.expectedVersion){op.state='failed';op.message='云端版本已变化，本次修改未确认生效，请刷新后核对';write(op);fail(op.message,409);}
  if(op.taskId){op.state='failed';op.message='云端版本已变化，修改未应用；请刷新后重试';write(op);fail(op.message,409);}
  return pending(op);
 }
 async function updateLocked(id,body){
  const {requestId,revision,expectedCloudVersion,changes}=body;opFile(requestId);
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify({id,revision,expectedCloudVersion,changes:Object.entries(changes||{}).sort(([a],[b])=>a.localeCompare(b))})).digest('hex');
  const prior=read(requestId);if(prior){if(prior.fingerprint!==fingerprint)fail('同一同步编号不能提交不同修改',409);return checkLocked(requestId);}
  const clean=store.prepare(id,revision,changes);
  if(!Number.isSafeInteger(expectedCloudVersion)||expectedCloudVersion<1)fail('请刷新云端模板版本后再保存',409);
  if(operations().some(o=>o.templateId===id&&pendingStates.includes(o.state)))fail('这套模板有同步待确认，请先检查同步结果',409);
  const row=await cloud.get(id);if(!row||row.id!==id)fail('云端模板或标准素材尚未配置，不能直接上架',409);
  if(row.version!==expectedCloudVersion)fail('云端模板版本已变化，请刷新后再保存',409);
  const fields={...Object.fromEntries(liveKeys.filter(k=>clean[k]!==undefined).map(k=>[k,clean[k]])),status:clean.status??row.status,cost:clean.cost??row.cost};
  if(!['published','draft'].includes(fields.status))fail('当前模板状态不支持编辑');
  if(!Number.isSafeInteger(fields.cost)||fields.cost<1||fields.cost>100000)fail('积分价格须为 1—100000 的整数');
  if(fields.status==='published'&&(!row.prompt?.trim()||!/^cloud:\/\//.test(row.referenceFileID||'')||!/^cloud:\/\//.test(row.cover||'')||!row.gallery?.length||row.gallery.some(u=>!/^cloud:\/\//.test(u))))fail('上架前须配置完整标准素材和参考图');
  const op={id:requestId,templateId:id,expectedVersion:expectedCloudVersion,changes:clean,fields,fingerprint,state:'submitting',createdAt:new Date().toISOString()};write(op);
  try{
   const result=await cloud.update(id,expectedCloudVersion,{...fields,lastAdminOperationId:requestId,updatedAt:Date.now()});
   if(result.status==='pending'){op.state='pending';op.taskId=result.taskId;write(op);return pending(op);}
   if(result.matched===0){op.state='failed';op.message='云端模板版本已变化，请刷新后再保存';write(op);fail(op.message,409);}
   const done=await reconcile(op);if(done)return done;
   op.state='unknown';write(op);return pending(op);
  }catch(error){
   if(op.state==='failed')throw error;
   try{const done=await reconcile(op);if(done)return done;}catch(_){}
   op.state='unknown';write(op);return pending(op);
  }
 }
 async function withLock(id,fn){const previous=locks.get(id)||Promise.resolve();const work=previous.catch(()=>{}).then(fn);locks.set(id,work);try{return await work;}finally{if(locks.get(id)===work)locks.delete(id);}}
 return {
  async catalog(){
   const data=store.read(),syncOperations=operations().filter(o=>pendingStates.includes(o.state)).map(pending);
   try{const rows=await cloud.list(),byId=new Map(rows.map(r=>[r.id,r]));return {...data,records:data.records.map(r=>mergeRemote(r,byId.get(r.id))),cloud:{connected:true,checkedAt:new Date().toISOString()},syncOperations};}
   catch(_){return {...data,cloud:{connected:false,error:'云端连接不可用，请确认微信开发者工具已登录并完成连接授权；当前显示上次保存记录'},syncOperations};}
  },
  async get(id){const record=store.get(id);return mergeRemote(record,await cloud.get(id));},
  async update(id,body){return withLock(id,()=>updateLocked(id,body));},
  async check(id){const op=read(id);if(!op)fail('同步记录不存在',404);return withLock(op.templateId,()=>checkLocked(id));},
 };
}
module.exports={createPublicationService,mergeRemote};
