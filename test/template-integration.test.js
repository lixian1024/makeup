const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const records = JSON.parse(fs.readFileSync(path.join(__dirname,'../data/template-library/catalog.json'))).records;

test('generated catalog reuses 120 templates without exporting personal trials or creation prompts', () => {
  const {buildTemplates} = require('../scripts/build-miniprogram-templates');
  const bundle = buildTemplates(records);
  assert.equal(bundle.preview.length,120);
  assert.deepEqual(['portrait','makeup','hair'].map(t=>bundle.preview.filter(r=>r.type===t).length),[60,30,30]);
  assert.equal(bundle.drafts.length,120);
  assert.ok(bundle.preview.every(t=>t.sample && t.pendingReview && t.gallery.length));
  assert.ok(bundle.drafts.every(t=>t.status==='draft' && t.cost===null));
  assert.ok(bundle.drafts.every(t=>t.imageProvider==='volcengine' && t.imageModel==='doubao-seedream-5-0-flash-260915'));
  assert.equal(bundle.drafts.find(t=>t.id==='tpl-120-m002').prompt.startsWith('图1是用户本人'),true);
  assert.ok(bundle.assets.every(a=>!a.path.includes('tryon') && !a.path.includes('model-compare')));
  assert.equal(new Set(bundle.assets.map(a=>a.path)).size,480);
  assert.ok(!JSON.stringify(bundle.preview).includes('prompt'));
  assert.ok(!JSON.stringify(bundle).includes('source_path'));
  assert.ok(bundle.preview.every(t=>t.gallery.every(url=>url.startsWith('http://127.0.0.1:8767/files/'))));
});

test('exporter rejects missing standard reference and unsafe asset URLs', () => {
  const {buildTemplates} = require('../scripts/build-miniprogram-templates');
  const r = structuredClone(records[1]);
  r.generationConfig.production.receipts=[];
  assert.throws(()=>buildTemplates([r]),/主图|参考/);
  assert.throws(()=>buildTemplates(records,{assetBase:'http://external.example/files/'}),/HTTPS|本机/);
});

function service({platform='devtools',version='develop',cloudItems=[],cloudError=false,authoritative=false,templateError="模板不存在"}={}) {
  const wx = {
    downloadFile:({url,success})=>success({statusCode:200,tempFilePath:'wxfile://fixture/'+encodeURIComponent(url)}),
    getDeviceInfo:()=>({platform}),getAccountInfoSync:()=>({miniProgram:{envVersion:version}}),
    cloud:{callFunction:async ({data})=>{
      if(cloudError) throw new Error('offline');
      if (data.action==='getTemplate') { const item=cloudItems.find(t=>t.id===data.id); if(!item) return {result:{ok:false,error:templateError}}; return {result:{ok:true,data:item}}; }
      return {result:{ok:true,data:{items:cloudItems,authoritative}}};
    }}
  };
  const file=path.join(__dirname,'../miniprogram/services/beauty.js');
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{module,exports:module.exports,setTimeout,clearTimeout,wx,require:key=>key==='./auth'?{isLoggedIn:()=>false}:key==='../utils/config'?{cloudEnvId:'test'}:require(path.resolve(path.dirname(file),key))});
  return module.exports;
}

test('DevTools catalog and detail use generated templates while preserving published cloud entries',async()=>{
  const b=service({cloudItems:[{id:'published',type:'hair',name:'cloud template'}]});
  const c=await b.catalog();
  assert.equal(c.items.length,121);
  const p=await b.getTemplate('tpl-120-m002');
  assert.equal(p.pendingReview,true);
  assert.equal(p.name,records[61].name);
  assert.equal(c.items.find(t=>t.id===p.id).cover,p.cover);
});

test('release and real devices never expose localhost templates even when cloud is offline',async()=>{
  for(const opts of [{version:'release'},{platform:'ios'},{platform:'android'}]){
    const b=service({...opts,cloudError:true});
    const c=await b.catalog();
    assert.ok(c.items.every(t=>!t.cover.includes('127.0.0.1')));
    assert.ok(c.items.every(t=>!t.pendingReview));
    await assert.rejects(b.getTemplate('tpl-120-m002'),/offline/);
  }
});

test('exporter refuses a personal trial accidentally registered as a standard template image',()=>{
  const {buildTemplates}=require('../scripts/build-miniprogram-templates');
  const r=structuredClone(records[1]);
  r.generationConfig.production.receipts[0].asset_path='output/template-tryon-20261018/portrait.png';
  assert.throws(()=>buildTemplates([r]),/标准图片/);
});

test('DevTools images are downloaded to native temp files before entering image components',async()=>{
  const b=service({cloudError:true});
  const result=await b.catalog();
  assert.ok(result.items.every(t=>t.cover.startsWith('wxfile://')));
  const detail=await b.getTemplate('tpl-120-m002');
  assert.ok(detail.cover.startsWith('wxfile://'));
});

test('a fully published catalog enables services in DevTools without preview warnings',async()=>{
 const cloudItems=records.filter(t=>t.planId).map(t=>({id:t.id,type:t.type,status:'published',cost:20,cover:'https://storage.example/'+t.id+'.webp'}));
 const b=service({cloudItems});
 const result=await b.catalog();
 assert.equal(result.items.length,120);
 assert.equal(result.reference,false);
 assert.equal(result.error,'');
 assert.ok(result.items.every(t=>t.status==='published' && !t.pendingReview));
});


test('authoritative cloud catalogs never restore an offline template from local previews',async()=>{
 const b=service({cloudItems:[{id:'other',status:'published'}],authoritative:true});
 const r=await b.catalog();assert.equal(r.items.length,1);assert.equal(r.reference,false);
 const empty=await service({authoritative:true}).catalog();assert.equal(empty.items.length,0);assert.equal(empty.reference,false);
 const down=service({templateError:'模板已下架或不存在'});
 await assert.rejects(down.getTemplate('tpl-120-m002'),/下架/);
});
