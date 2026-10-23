'use strict';
const {fail}=require('./validation'),{cloudAsset}=require('./template-service');
const privateText=/(?:template-tryon|original\.(?:jpe?g|png)|data:image|base64,|(?:OPENROUTER|ARK)_API_KEY|\.env(?:\b|\/))/i;
const plain=s=>typeof s==='string'&&!privateText.test(s)?s:'';
function prepareMigration(catalog){
 if(!Array.isArray(catalog?.records))fail('模板资料格式无效');
 const records=catalog.records.map(r=>{
  if(!/^[A-Za-z0-9_-]{1,160}$/.test(r.id||'')||!['portrait','makeup','hair'].includes(r.type))fail('模板编号或类型无效');
  const standard=(r.assets||[]).filter(a=>/^output\/(?:template-production-120-20261018\/[PMH]\d{3}\/(?:\d{2}|crop-(?:eyes|cheek|lips))|template-samples-20261018\/[^/]+)\.png$/.test(a.path||'')&&/^[a-f0-9]{64}$/.test(a.sha256||''));
  if(!standard.length)fail('模板 '+r.id+' 缺少已核对标准素材');
  return {id:r.id,revision:1,planId:plain(r.planId),output:plain(r.output),changeScope:plain(r.changeScope),parameters:(r.parameters||[]).filter(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='string'&&!privateText.test(v))),steps:(r.steps||[]).map(plain).filter(Boolean),palette:(r.palette||[]).map(plain).filter(Boolean),review:(r.batchReview?.observations||[]).map(plain).filter(Boolean),notes:''};
 });
 if(new Set(records.map(r=>r.id)).size!==records.length)fail('模板编号重复');
 return {records,report:{sourceRecords:catalog.records.length,metadataRecords:records.length,privateAttachments:0,copiedImageFiles:0,productionWrites:0}};
}
async function importMetadata({repo,records,collections={metadata:'v3_admin_templates',templates:'v3_templates'},apply=false}){
 const result={preview:!apply,total:records.length,inserted:0,skipped:0};if(!apply)return result;
 for(const record of records){const inserted=await repo.transaction(async tx=>{
  if(await tx.get(collections.metadata,record.id))return false;
  const live=await tx.get(collections.templates,record.id);
  if(!live||!cloudAsset(live.cover)||!cloudAsset(live.referenceFileID)||!live.gallery?.length||live.gallery.some(x=>!cloudAsset(x)))fail('云端标准素材未配置：'+record.id,409);
  await tx.set(collections.metadata,record.id,record);return true;
 });if(inserted)result.inserted++;else result.skipped++;}
 return result;
}
module.exports={prepareMigration,importMetadata};
