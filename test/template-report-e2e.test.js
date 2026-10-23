const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createEngine}=require('../cloudfunctions/beautyV3/domain');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
const drafts=require('../data/template-release/drafts.json');
const png=require('@napi-rs/canvas').createCanvas(864,1152).toBuffer('image/png');
const renderer=require('../cloudfunctions/beautyV3/diagnosis-report');
function loadPage(name,beauty,wx){
  let spec;const file=path.join(__dirname,'../miniprogram/pages',name,name+'.js');
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{Page:p=>spec=p,wx,console,setTimeout,clearTimeout,require:key=>key.endsWith('/beauty')?beauty:key.endsWith('/auth')?{currentUser:()=>({_id:'alice'})}:require(path.resolve(path.dirname(file),key))});
  return {...spec,data:structuredClone(spec.data),setData(patch){Object.assign(this.data,patch);}};
}
function setup({failImage=false,missingImageKey=false}={}){
  const rows=new Map(),files=new Map(),storage=new Map(),calls=[];let chain=Promise.resolve();
  const k=(c,id)=>c+'/'+id;
  const repo={get:async(c,id)=>structuredClone(rows.get(k(c,id)) || null),put:async(c,id,v)=>rows.set(k(c,id),structuredClone(v)),list:async(c,where)=>[...rows].filter(([key,v])=>key.startsWith(c+'/')&&Object.entries(where).every(([x,y])=>v[x]===y)).map(([,v])=>structuredClone(v)),transaction(fn){const next=chain.then(()=>fn(repo));chain=next.catch(()=>{});return next;}};
  rows.set('users/alice',{status:'active',phoneVerified:true});rows.set('v3_profiles/alice',{gender:'女'});
  // Published status and price exist ONLY in this isolated fixture, never in exported drafts.
  for(const id of ['tpl-120-p002','tpl-120-m002','tpl-120-h002']){
    const draft=drafts.find(t=>t.id===id),referenceFileID='cloud://fixture/templates/'+id+'.png';
    rows.set('v3_templates/'+id,{...draft,status:'published',cost:20,referenceFileID});files.set(referenceFileID,png);
  }
  const cloud={
    downloadFile:async({fileID})=>{if(!files.has(fileID))throw new Error('missing file');return {fileContent:files.get(fileID)};},
    getTempFileURL:async({fileList})=>({fileList:fileList.map(id=>({tempFileURL:'https://storage.example/'+encodeURIComponent(id)}))}),
    uploadFile:async({cloudPath,fileContent})=>{const fileID='cloud://fixture/'+cloudPath;files.set(fileID,fileContent);return {fileID};},
    deleteFile:async({fileList})=>{fileList.forEach(id=>files.delete(id));return {fileList:fileList.map(fileID=>({fileID,status:0}))};}
  };
  const provider=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic-qwen',ARK_API_KEY:missingImageKey?'':'synthetic-ark'},async(url,body)=>{
    calls.push({url,body});
    if(url.endsWith('/images/generations')){
      if(failImage)throw new Error('合成模型失败');
      return {model:'doubao-seedream-5-0-flash-260915',data:[{b64_json:png.toString('base64'),output_format:'png'}]};
    }
    if(!body)return png;
    const check=body.messages[0].content.some(c=>c.type==='text'&&c.text.includes('检查用户本人单人照片'));
    return {choices:[{message:{content:JSON.stringify(check?{passed:true,message:'合成照片可用'}:{summary:'合成教程',steps:[{title:'按效果整理',tools:'梳具/妆刷',action:'根据实际生成结果操作'}]})}}]};
  });
  const engine=createEngine({repo,provider});
  const wx={
    getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
    getStorageSync:key=>storage.get(key)||'',setStorageSync:(key,value)=>storage.set(key,value),removeStorageSync:key=>storage.delete(key),
    setNavigationBarTitle(){},navigateTo(){},redirectTo({url}){wx.redirect=url;},
    chooseMedia({success}){success({tempFiles:[{size:png.length,tempFilePath:'/synthetic.png'}]});},
    getImageInfo:async(opts)=>{opts.success?.({type:'png'});return {type:'png'};},
    cloud:{
      ...cloud,
      uploadFile:async({cloudPath})=>cloud.uploadFile({cloudPath,fileContent:png}),
      callFunction:async({data})=>{try{return {result:{ok:true,data:await engine('alice',data)}};}catch(error){return {result:{ok:false,error:error.message}};}}
    }
  };
  const module={exports:{}};const file=path.join(__dirname,'../miniprogram/services/beauty.js');
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{wx,module,exports:module.exports,setTimeout,clearTimeout,require:key=>key==='./auth'?{isLoggedIn:()=>true}:key==='../utils/config'?{cloudEnvId:'fixture'}:require(path.resolve(path.dirname(file),key))});
  return {beauty:module.exports,wx,files,calls,engine,repo};
}

for(const [id,type] of [['tpl-120-p002','portrait'],['tpl-120-m002','makeup'],['tpl-120-h002','hair']]){
  test(type+' native page flow → task engine → Volcengine Seedream Flash adapter → visible report (synthetic only)',async(t)=>{
    // Synthetic geometry replaces face inference only; real masking/cropping/PNG decoding still run.
    if(type==='portrait')t.mock.method(renderer,'detect',async()=>({regions:{oval:[[200,180],[600,180],[600,650],[200,650]]}}));
    const f=setup();const template=await f.beauty.getTemplate(id);
    assert.ok(template.gallery?.length,'published detail must retain standard gallery');
    assert.equal(template.prompt,undefined);assert.equal(template.referenceFileID,undefined);
    const flow=loadPage('flow',f.beauty,f.wx);await flow.onLoad({type,templateId:id});
    flow.choosePhoto();flow.consent();await flow.checkPhoto();
    assert.equal(flow.data.stage,'confirm');assert.equal(flow.data.check.cost,20);
    await flow.submit();assert.match(f.wx.redirect,/\/pages\/task\/task\?id=/);
    const taskId=f.wx.redirect.split('id=')[1];
    const task=loadPage('task',f.beauty,f.wx);task.onLoad({id:taskId});
    // Follow the visible page lifecycle; unload below clears periodic polling.
    task.visible=true;await task.load();
    for(let i=0;i<100;i++){
      const current=await f.beauty.call('getTask',{id:taskId});
      if(['completed','failed'].includes(current.status))break;
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    await task.load();
    task.onUnload();
    assert.equal(task.data.task.status,'completed');
    assert.match(task.data.task.result.imageUrl,/https:\/\/storage.example/);
    if(type==='makeup')assert.equal(task.data.task.result.steps[0].title,'按效果整理');
    if(type==='hair'){
      assert.match(task.data.task.result.steps[0].action,/短发不能.*变长/);
      assert.ok(task.data.task.result.steps.some(step=>step.title==='按效果整理'));
    }
    assert.equal(task.data.before,'/synthetic.png');
    assert.equal((await f.beauty.call('account')).wallet.spent,20);
    assert.equal(f.calls.filter(c=>c.url.endsWith('/images/generations')).length,1);
    const stored=await f.repo.get('v3_tasks',taskId);
    assert.equal(f.files.has(stored.fileID),false);
    assert.equal(stored.template.imageProvider,'volcengine');assert.equal(stored.template.imageModel,'doubao-seedream-5-0-flash-260915');
    assert.ok(f.calls.every(c=>!c.url.includes('openrouter')));
    assert.ok(![...f.files.keys()].some(k=>k.includes('beauty-inputs')));
    await f.beauty.call('runTask',{id:taskId});
    assert.equal(f.calls.filter(c=>c.url.endsWith('/images/generations')).length,1);
  });
}

test('failed model is shown as failed and refunds held points without inventing report',async()=>{
  const f=setup({failImage:true});const flow=loadPage('flow',f.beauty,f.wx);
  await flow.onLoad({type:'makeup',templateId:'tpl-120-m002'});flow.choosePhoto();flow.consent();await flow.checkPhoto();await flow.submit();
  const id=f.wx.redirect.split('id=')[1];await f.beauty.runTask(id);
  const result=await f.beauty.call('getTask',{id});
  assert.equal(result.status,'failed');assert.equal(result.result,null);
  const {wallet}=await f.beauty.call('account');assert.deepEqual([wallet.available,wallet.held,wallet.spent],[100,0,0]);
});

test('missing image configuration prevents any third-party photo check or task hold',async()=>{
  const f=setup({missingImageKey:true});const flow=loadPage('flow',f.beauty,f.wx);
  await flow.onLoad({type:'makeup',templateId:'tpl-120-m002'});flow.choosePhoto();flow.consent();await flow.checkPhoto();
  assert.equal(flow.data.check,null);assert.match(flow.data.error,/配置/);assert.equal(f.calls.length,0);
  assert.ok(![...f.files.keys()].some(k=>k.includes('beauty-inputs')));
  assert.equal((await f.beauty.call('account')).wallet.held,0);
});

test('a retired queued model is failed and refunded without paid generation',async()=>{
 const f=setup();const fileID='cloud://fixture/beauty-inputs/alice/old.png';f.files.set(fileID,png);
 const checked=await f.engine('alice',{action:'checkPhoto',type:'makeup',templateId:'tpl-120-m002',fileID,consented:true});
 const task=await f.engine('alice',{action:'createTask',checkId:checked.id,expectedCost:20,requestId:'retired-model'});
 const stored=await f.repo.get('v3_tasks',task.id);stored.template.imageProvider='openrouter';stored.template.imageModel='bytedance-seed/seedream-5-0-flash';await f.repo.put('v3_tasks',task.id,stored);
 const before=f.calls.length;const failed=await f.engine('alice',{action:'runTask',id:task.id});
 assert.equal(failed.status,'failed');assert.match(failed.error,/模型配置.*更新/);assert.equal(f.calls.length,before);assert.equal(f.files.has(fileID),false);
 const {wallet}=await f.beauty.call('account');assert.deepEqual([wallet.available,wallet.held,wallet.spent],[100,0,0]);
});
