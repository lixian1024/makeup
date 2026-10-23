'use strict';
const {digest}=require('./auth-service'),{fail}=require('./validation');
const uuid=id=>{if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id||''))fail('同步编号无效');};
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const fingerprint=v=>digest(JSON.stringify(canonical(v)));
const pending=(id,resource)=>({pending:true,operationId:id,...(resource?{templateId:resource}:{}),message:'云端结果尚待核对，请检查同步结果；不会重复提交修改'});
async function executeOperation({repo,collections,id,actor,kind,resource,fingerprint:print,apply,now=Date.now}){
 uuid(id);
 try{return await repo.transaction(async tx=>{
  const old=await tx.get(collections.operations,id);
  if(old){if(old.fingerprint!==print||old.actor!==actor.username||old.kind!==kind||old.resource!==resource)fail('同一同步编号不能提交不同修改',409);return old.result;}
  const {result,changes}=await apply(tx);
  await tx.set(collections.operations,id,{id,kind,resource,actor:actor.username,fingerprint:print,state:'completed',changes,result,completedAt:now()});
  return result;
 });}catch(error){if(error.expose)throw error;return pending(id,kind==='template'?resource:null);}
}
async function checkOperation({repo,collections,id,actor,kind}){
 uuid(id);const op=await repo.get(collections.operations,id);
 if(!op)return pending(id);
 if(op.actor!==actor.username||op.kind!==kind)fail('无法访问此操作记录',403);
 return op.result;
}
module.exports={executeOperation,checkOperation,fingerprint,pending};
