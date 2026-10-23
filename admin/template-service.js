'use strict';
const {validateChanges,fail}=require('./validation'),{present,liveKeys}=require('./template-presenter');
const {executeOperation,checkOperation,fingerprint}=require('./operations');
const validId=id=>{if(!/^[A-Za-z0-9_-]{1,160}$/.test(id||''))fail('模板编号无效');};
const cloudAsset=s=>typeof s==='string'&&/^cloud:\/\/[A-Za-z0-9_.-]+\/[^\s]+$/.test(s);
async function all(repo,c){let rows=[],offset=0;for(;;){const page=await repo.list(c,{offset,limit:100});rows.push(...page);if(page.length<100)return rows;offset+=100;if(offset>=10000)fail('模板数量超出当前后台范围',503);}}
function createTemplateService({repo,app,config,now=Date.now}){
 const C=config.collections;
 async function get(id){validId(id);const row=await repo.get(C.templates,id);if(!row)fail('模板不存在',404);return present(row,await repo.get(C.metadata,id)||{},config.envId);}
 return {
  async catalog(){const [rows,metadata]=await Promise.all([all(repo,C.templates),all(repo,C.metadata)]);const byId=new Map(metadata.map(r=>[r._id||r.id,r]));return {schemaVersion:1,revision:1,updatedAt:new Date(now()).toISOString(),records:rows.map(r=>present(r,byId.get(r.id||r._id)||{},config.envId)),materials:[],excluded:[],storage:{catalog:'CloudBase v3_templates + v3_admin_templates',mode:'cloud',snapshot:'不发布离线快照'},cloud:{connected:true,mode:'online'},syncOperations:[]};},get,
  async update(id,body,actor){
   validId(id);const {requestId,revision,expectedCloudVersion,changes}=body||{},clean=validateChanges(changes,true);
   if(!Number.isSafeInteger(revision)||revision<1||!Number.isSafeInteger(expectedCloudVersion)||expectedCloudVersion<1)fail('请刷新模板版本后保存',409);
   return executeOperation({repo,collections:C,id:requestId,actor,kind:'template',resource:id,fingerprint:fingerprint({id,revision,expectedCloudVersion,changes:clean}),now,apply:async tx=>{
    const row=await tx.get(C.templates,id),meta=await tx.get(C.metadata,id)||{id,revision:1};
    if(!row)fail('模板不存在',404);
    if(row.version!==expectedCloudVersion||meta.revision!==revision)fail('模板版本已变化，请刷新后再保存',409);
    const fields={...Object.fromEntries(liveKeys.filter(k=>clean[k]!==undefined).map(k=>[k,clean[k]])),status:clean.status??row.status,cost:clean.cost??row.cost};
    if(!['published','draft'].includes(fields.status)||!Number.isSafeInteger(fields.cost)||fields.cost<1||fields.cost>100000)fail('状态或积分价格无效');
    if(fields.status==='published'&&(!row.prompt?.trim()||!cloudAsset(row.cover)||!cloudAsset(row.referenceFileID)||!row.gallery?.length||row.gallery.some(v=>!cloudAsset(v))))fail('上架前须配置完整标准素材和参考图');
    const updated={...row,...fields,version:row.version+1,lastAdminOperationId:requestId,updatedAt:now()},updatedMeta={...meta,...(clean.notes!==undefined?{notes:clean.notes}:{}),revision:meta.revision+1,updatedAt:new Date(now()).toISOString()};
    await tx.set(C.templates,id,updated);await tx.set(C.metadata,id,updatedMeta);
    return {result:{record:present(updated,updatedMeta,config.envId)},changes:{before:Object.fromEntries(Object.keys(fields).map(k=>[k,row[k]??null])),after:fields,notesChanged:clean.notes!==undefined}};
   }});
  },
  check:(id,actor)=>checkOperation({repo,collections:C,id,actor,kind:'template'}),
  async asset(id,index){
   validId(id);const row=await repo.get(C.templates,id);if(!row)fail('模板不存在',404);
   if(index!=='cover'&&(!Number.isSafeInteger(index)||index<0))fail('素材编号无效',404);
   const fileID=index==='cover'?row.cover:row.gallery?.[index];if(!cloudAsset(fileID))fail('素材未登记',404);
   const result=await app.getTempFileURL({fileList:[fileID]});const entry=result.fileList?.find(r=>r.fileID===fileID&&(!r.code||r.code==='SUCCESS'));
   let url;try{url=new URL(entry?.tempFileURL);}catch{fail('云端素材暂时不可用',503);}
   if(url.protocol!=='https:'||url.username||url.password)fail('云端素材地址无效',503);
   return {url:url.href};
  },
 };
}
module.exports={createTemplateService,cloudAsset};
