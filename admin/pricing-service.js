'use strict';
const {fail}=require('./validation'),{executeOperation,checkOperation,fingerprint}=require('./operations');
function validate(p){if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==2||!['diagnosis','problem'].every(k=>Object.hasOwn(p,k)&&Number.isSafeInteger(p[k])&&p[k]>=1&&p[k]<=100000))fail('两项服务积分价格须为 1—100000 的整数');return {diagnosis:p.diagnosis,problem:p.problem};}
const expose=row=>row?{configured:true,pricing:validate(row.pricing),version:row.version,updatedAt:row.updatedAt}:{configured:false,pricing:{diagnosis:60,problem:20},version:0};
function createPricingService({repo,config,now=Date.now}){
 const C=config.collections;
 return {
  async get(){return expose(await repo.get(C.settings,'service-pricing'));},
  async update(body,actor){const {requestId,expectedVersion}=body||{},pricing=validate(body?.pricing);if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0)fail('请刷新定价版本后保存',409);
   return executeOperation({repo,collections:C,id:requestId,actor,kind:'pricing',resource:'service-pricing',fingerprint:fingerprint({expectedVersion,pricing}),now,apply:async tx=>{
    const row=await tx.get(C.settings,'service-pricing');if((row?.version||0)!==expectedVersion)fail('云端定价版本已变化，请刷新后保存',409);
    const updated={...row,pricing,version:expectedVersion+1,updatedAt:now(),lastAdminOperationId:requestId};await tx.set(C.settings,'service-pricing',updated);
    return {result:expose(updated),changes:{before:row?.pricing||null,after:pricing}};
   }});
  },check:(id,actor)=>checkOperation({repo,collections:C,id,actor,kind:'pricing'}),
 };
}
module.exports={createPricingService};
