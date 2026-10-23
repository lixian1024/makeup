const fs = require('node:fs');
const path = require('node:path');
const { SEEDREAM_CONFIG } = require('../cloudfunctions/beautyV3/seedream-image');

function buildTemplates(records, {assetBase='http://127.0.0.1:8767/files/'}={}) {
  const base = new URL(assetBase);
  if(base.protocol!=='https:' && !(base.protocol==='http:' && ['127.0.0.1','localhost'].includes(base.hostname)))
    throw new Error('素材地址须使用 HTTPS 或本机预览服务');
  if(base.username || base.password || base.search || base.hash) throw new Error('素材地址不能带凭据或参数');
  const assets=new Map(),preview=[],drafts=[];
  function asset(p) {
    if(typeof p!=='string' || !/^output\/template-(?:production-[^/]+\/[PMH]\d{3}\/(?:0[1-4]\.png|list-preview\.webp)|samples-\d{8}\/[^/]+\.png)$/.test(p) || p.includes('..') || p.includes('\\') || !/\.(png|webp)$/.test(p))
      throw new Error('模板标准图片路径无效');
    return new URL(p.split('/').map(encodeURIComponent).join('/'),assetBase.replace(/\/?$/,'/')).href;
  }
  for(const r of records) {
    if(!/^[PMH]\d{3}$/.test(r.planId) || !['portrait','makeup','hair'].includes(r.type)) continue;
    const receipts=r.generationConfig?.production?.receipts || [];
    const main=receipts.find(x=>x.role?.startsWith('01 '));
    if(!main?.asset_path || !r.thumbnail?.path) throw new Error(r.id+' 缺少标准主图参考');
    const prompt=r.generationConfig?.tryOn?.requestTemplate?.prompt;
    if(!prompt?.trim()) throw new Error(r.id+' 缺少换人提示词');
    const common={id:r.id,name:r.name,type:r.type,category:r.category,description:r.description,
      requirements:r.requirements,tags:r.tags || [],version:r.revision || 1,planId:r.planId};
    const gallery=receipts.map(a=>{
      assets.set(a.asset_path,{path:a.asset_path,sha256:a.sha256,url:asset(a.asset_path)});
      return asset(a.asset_path);
    });
    assets.set(r.thumbnail.path,{path:r.thumbnail.path,sha256:r.thumbnail.sha256,url:asset(r.thumbnail.path)});
    preview.push({...common,cover:asset(r.thumbnail.path),gallery,sample:true,pendingReview:true,status:'draft',cost:null});
    drafts.push({...common,status:'draft',cost:null,cover:asset(r.thumbnail.path),gallery,
      prompt,referenceFileID:'',referenceSource:main.asset_path,
      ...SEEDREAM_CONFIG});
  }
  return {preview,drafts,assets:[...assets.values()]};
}
if(require.main===module) {
  const root=path.resolve(__dirname,'..');
  const data=JSON.parse(fs.readFileSync(path.join(root,'data/template-library/catalog.json')));
  const bundle=buildTemplates(data.records,{assetBase:process.env.TEMPLATE_ASSET_BASE || undefined});
  const target=path.join(root,'data/template-release');fs.mkdirSync(target,{recursive:true});
  fs.writeFileSync(path.join(root,'miniprogram/data/generated-templates.js'),'// Generated from local catalog; DevTools preview only. Never includes private trials.\nmodule.exports = '+JSON.stringify(bundle.preview,null,2)+';\n');
  fs.writeFileSync(path.join(target,'drafts.json'),JSON.stringify(bundle.drafts,null,2)+'\n');
  fs.writeFileSync(path.join(target,'assets.json'),JSON.stringify(bundle.assets,null,2)+'\n');
  console.log(`Built ${bundle.preview.length} local previews, ${bundle.drafts.length} unpublished drafts, ${bundle.assets.length} standard assets. No cloud writes.`);
}
module.exports={buildTemplates};
