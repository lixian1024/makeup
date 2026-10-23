const test=require('node:test'),assert=require('node:assert/strict');
const {createSeedreamGenerator}=require('../cloudfunctions/beautyV3/seedream-image');
const {createBudget}=require('../cloudfunctions/beautyV3/latency-budget');
const png=require('@napi-rs/canvas').createCanvas(768,1024).toBuffer('image/png');
const ref=Buffer.concat([png,Buffer.from('template')]);
const task={type:'portrait',fileID:'cloud://env/subject',template:{referenceFileID:'cloud://env/template'}};
const prepared={prepare:async()=>({template:ref,subject:png,bbox:[300,100,600,400]})};
test('Seedream uses the dedicated image API with template-first references and a detected face box',async()=>{
 let call;const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async(url,body,key,timeout)=>{call={url,body,key,timeout};return {data:[{b64_json:png.toString('base64'),media_type:'image/png'}]};},prepared);
 const result=await gen.generate(task,createBudget(37000));assert.deepEqual(result,png);
 assert.equal(call.url,'https://ark.cn-beijing.volces.com/api/v3/images/generations');assert.equal(call.body.model,'doubao-seedream-5-0-flash-260915');
 assert.equal(call.body.image[0],'data:image/png;base64,'+ref.toString('base64'));
 assert.equal(call.body.image[1],'data:image/png;base64,'+png.toString('base64'));
 assert.match(call.body.prompt,/<bbox>300 100 600 400<\/bbox>/);assert.match(call.body.prompt,/图2.*唯一.*身份/);
 assert.equal(call.body.provider,undefined);assert.equal(call.body.n,undefined);assert.equal(call.body.resolution,undefined);assert.equal(call.body.size,'864x1152');assert.equal(call.body.response_format,'b64_json');assert.equal(call.body.output_format,'png');assert.equal(call.key,'synthetic');assert.ok(call.timeout<=35000);
 assert.equal(call.body.mask,undefined);assert.equal(call.body.identity_strength,undefined);
});
test('failed Seedream edits never retry, silently use Qwen or accept undecodable output',async()=>{
 for(const response of [{error:{message:'private upstream error'}},{data:[{b64_json:Buffer.from('broken').toString('base64'),media_type:'image/png'}]},{data:[{b64_json:png.toString('base64'),media_type:'image/svg+xml'}]}]){
  let calls=0;const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>{calls++;return response;},prepared);
  await assert.rejects(gen.generate(task,createBudget(37000)),/图片|PNG|模型/);assert.equal(calls,1);
 }
});
test('invalid local face localization blocks requests rather than inventing edit coordinates',async()=>{
 let calls=0;const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>{calls++;},{prepare:async()=>({...await prepared.prepare(),bbox:[-1,20,1000,200]})});
 await assert.rejects(gen.generate(task,createBudget(37000)),/定位/);assert.equal(calls,0);
});

test('Seedream JPEG bytes are decoded and normalized to PNG without a second model call',async()=>{
 const {createCanvas}=require('@napi-rs/canvas'),c=createCanvas(768,1024);c.getContext('2d').fillRect(0,0,768,1024);const jpeg=c.toBuffer('image/jpeg');
 for(const media_type of ['image/jpeg',undefined]){let calls=0;const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>{calls++;return {data:[{b64_json:jpeg.toString('base64'),...(media_type?{media_type}:{})}]};},prepared);const pngBytes=await gen.generate(task,createBudget(37000));assert.equal(pngBytes.toString('ascii',1,4),'PNG');assert.equal(calls,1);}
});

test('all image modules use Volcengine even with obsolete routing flags and reference metadata',()=>{
 const {createProvider}=require('../cloudfunctions/beautyV3/provider');
 const p=createProvider({}, {DASHSCOPE_API_KEY:'synthetic',ARK_API_KEY:'synthetic',OPENROUTER_API_KEY:'obsolete',V3_PORTRAIT_PROVIDER:'qwen'},async()=>{});
 for(const type of ['hair','makeup','portrait']){
  assert.deepEqual(p.imageConfigFor({type,template:{imageProvider:'dashscope',imageModel:'qwen-image-3.0-pro'}}),{imageProvider:'volcengine',imageModel:'doubao-seedream-5-0-flash-260915'});
  assert.equal(p.ready({...task,type}),true);
  assert.equal(createProvider({}, {DASHSCOPE_API_KEY:'synthetic',OPENROUTER_API_KEY:'obsolete'},async()=>{}).ready({...task,type}),false);
 }
});
test('persisted tasks with a retired model fail before transmission rather than silently mislabel the new model',async()=>{
 let calls=0,preparations=0;
 const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>{calls++;},{prepare:async()=>{preparations++;return prepared.prepare();}});
 for(const [imageProvider,imageModel] of [['dashscope','qwen-image-3.0-pro'],['openrouter','bytedance-seed/seedream-5-0-flash']])
  await assert.rejects(gen.generate({...task,template:{...task.template,imageProvider,imageModel}},createBudget(37000)),/模型配置.*更新|重新生成/);
 assert.equal(calls,0);assert.equal(preparations,0);
});
test('an OpenRouter key alone cannot authorize any direct image call',async()=>{
 let calls=0;const gen=createSeedreamGenerator({}, {OPENROUTER_API_KEY:'obsolete'},async()=>{calls++;},prepared);
 await assert.rejects(gen.generate(task,createBudget(37000)),/尚未配置/);assert.equal(calls,0);
});
test('a PNG thumbnail or wrong aspect ratio cannot be delivered as a 1K portrait',async()=>{
 const {createCanvas}=require('@napi-rs/canvas');
 for(const [w,h] of [[1,1],[768,768],[300,400]]){const tiny=createCanvas(w,h).toBuffer('image/png');const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>({data:[{b64_json:tiny.toString('base64'),media_type:'image/png'}]}),prepared);await assert.rejects(gen.generate(task,createBudget(37000)),/尺寸|比例/);}
});

test('a per-image error or mismatched returned model cannot deliver pixels',async()=>{
 for(const response of [{data:[{error:{code:'OutputImageSensitiveContentDetected'},b64_json:png.toString('base64')}]},{model:'doubao-seedream-5-0-pro-260628',data:[{b64_json:png.toString('base64')}]}]){
  const gen=createSeedreamGenerator({}, {ARK_API_KEY:'synthetic'},async()=>response,prepared);
  await assert.rejects(gen.generate(task,createBudget(37000)),/模型|图片/);
 }
});

test('portrait preprocessing removes template facial details and crops the subject without changing the template scene',async(t)=>{
 const {createCanvas,loadImage}=require('@napi-rs/canvas');
 const renderer=require('../cloudfunctions/beautyV3/diagnosis-report');
 const {prepareMasked}=require('../cloudfunctions/beautyV3/seedream-image');
 const template=createCanvas(864,1152),tc=template.getContext('2d');
 tc.fillStyle='#123456';tc.fillRect(0,0,864,1152);tc.fillStyle='#cc9977';tc.fillRect(200,180,400,470);
 tc.fillStyle='#000000';tc.fillRect(300,280,200,50);
 const subject=createCanvas(864,1152),sc=subject.getContext('2d');
 sc.fillStyle='#ff0000';sc.fillRect(0,0,864,1152);sc.fillStyle='#00ff00';sc.fillRect(200,180,400,470);
 const templateBytes=template.toBuffer('image/png'),subjectBytes=subject.toBuffer('image/png');
 t.mock.method(renderer,'detect',async()=>({regions:{oval:[[200,180],[600,180],[600,650],[200,650]]}}));
 const input=await prepareMasked({downloadFile:async({fileID})=>({fileContent:fileID===task.fileID?subjectBytes:templateBytes})},task);
 const edited=await loadImage(input.template),face=await loadImage(input.subject);
 assert.deepEqual([edited.width,edited.height],[864,1152]);assert.deepEqual([face.width,face.height],[768,768]);
 const out=createCanvas(864,1152),oc=out.getContext('2d');oc.drawImage(edited,0,0);
 assert.deepEqual([...oc.getImageData(10,10,1,1).data],[18,52,86,255],'template scene stays intact before generation');
 assert.deepEqual([...oc.getImageData(400,300,1,1).data],[204,153,119,255],'original template eye detail is actually erased');
 const faceCanvas=createCanvas(768,768),fc=faceCanvas.getContext('2d');fc.drawImage(face,0,0);
 assert.deepEqual([...fc.getImageData(384,384,1,1).data],[0,255,0,255],'face reference comes from the subject');
});
