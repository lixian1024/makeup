const test=require('node:test'),assert=require('node:assert/strict');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
const {createCanvas}=require('@napi-rs/canvas');
const png=createCanvas(864,1152).toBuffer('image/png');
const reference=Buffer.concat([png,Buffer.from('style-reference')]);
const endpoint='https://ark.cn-beijing.volces.com/api/v3/images/generations';
function fixture(type='makeup'){
 const task={id:'t1',openid:'alice',type,fileID:'cloud://env/subject',template:{name:'冷玫瑰妆',prompt:'图1是用户本人，图2仅为参考模特。提取冷玫瑰棕妆容',referenceFileID:'cloud://env/template',imageProvider:'volcengine',imageModel:'doubao-seedream-5-0-flash-260915'}};
 const calls=[],uploads=[];
 const cloud={downloadFile:async({fileID})=>({fileContent:fileID===task.fileID?png:reference}),getTempFileURL:async({fileList})=>({fileList:fileList.map(id=>({tempFileURL:'https://storage.example/'+encodeURIComponent(id)}))}),uploadFile:async value=>{uploads.push(value);return {fileID:'cloud://env/result.png'};},deleteFile:async()=>{}};
 const transport=async(url,body,key,timeout)=>{
  calls.push({url,body,key,timeout});
  if(url===endpoint)return {model:'doubao-seedream-5-0-flash-260915',data:[{b64_json:png.toString('base64'),output_format:'png'}]};
  if(url.endsWith('/chat/completions'))return {choices:[{message:{content:JSON.stringify({summary:'实际效果教程',steps:[{title:'眼影',action:'沿原眼形少量晕染'}]})}}]};
  throw new Error('unexpected endpoint');
 };
 return {task,cloud,transport,calls,uploads,env:{DASHSCOPE_API_KEY:'text-key',ARK_API_KEY:'ark-key',OPENROUTER_API_KEY:'obsolete-key'}};
}
for(const type of ['hair','makeup'])test(type+' edits the subject with a style-only reference through Volcengine',async()=>{
 const f=fixture(type),p=createProvider(f.cloud,f.env,f.transport),out=await p.generate(f.task);
 assert.equal(f.calls.length,1);const call=f.calls[0];
 assert.equal(call.url,endpoint);assert.equal(call.key,'ark-key');assert.equal(call.body.model,'doubao-seedream-5-0-flash-260915');
 assert.deepEqual(call.body.image,[png,reference].map(b=>'data:image/png;base64,'+b.toString('base64')));
 assert.match(call.body.prompt,/图1.*本人/);assert.match(call.body.prompt,/图2.*模板.*参考/);assert.match(call.body.prompt,type==='hair'?/仅改变头发/:/仅改变妆容/);
 assert.match(call.body.prompt,/冷玫瑰棕/);assert.ok(call.timeout<=35000);
 assert.equal(out.imageFileID,'cloud://env/result.png');assert.equal(f.uploads[0].cloudPath,'beauty-results/alice/t1.png');assert.deepEqual(f.uploads[0].fileContent,png);
});
test('all text calls stay Max on DashScope while the image remains independently available',async()=>{
 const f=fixture(),p=createProvider(f.cloud,{...f.env,QWEN_MODEL:'qwen3.8-flash'},f.transport);
 const out=await p.generate(f.task),tutorial=await p.tutorial({...f.task,result:out});
 assert.equal(tutorial.steps.length,1);const text=f.calls.find(c=>c.url.endsWith('/chat/completions'));
 assert.equal(text.key,'text-key');assert.equal(text.body.model,'qwen3.8-max');assert.equal(text.body.max_tokens,1800);assert.equal(text.body.enable_thinking,false);assert.ok(text.timeout<=27000);
 assert.ok(text.body.messages[0].content.some(c=>c.image_url?.url==='https://storage.example/'+encodeURIComponent(out.imageFileID)));
});
test('missing reference is blocked before photo checks transmit anything',async()=>{
 const f=fixture(),p=createProvider(f.cloud,f.env,f.transport);f.cloud.downloadFile=async()=>{throw new Error('missing');};
 await assert.rejects(p.check(f.task.fileID,{type:'makeup',template:f.task.template}),/参考图/);assert.equal(f.calls.length,0);
 assert.equal(p.ready({...f.task,template:{}}),false);
});
test('image API failures never upload an invented result or fall back to another provider',async()=>{
 for(const response of [{error:{code:'AccessDenied'}},{data:[{url:'https://example.com/result.png'}]},{data:[{b64_json:Buffer.from('broken').toString('base64')}] }]){
  const f=fixture();let calls=0;const p=createProvider(f.cloud,f.env,async()=>{calls++;return response;});
  await assert.rejects(p.generate(f.task),/图片|模型/);assert.equal(calls,1);assert.equal(f.uploads.length,0);
 }
});
test('tutorial failure does not remove the image already delivered',async()=>{
 const f=fixture(),p=createProvider(f.cloud,f.env,(url,...args)=>{if(url.endsWith('/chat/completions'))throw new Error('文字服务不可用');return f.transport(url,...args);});
 const result=await p.generate(f.task);await assert.rejects(p.tutorial({...f.task,result}),/文字服务/);assert.equal(f.uploads.length,1);
});
test('an unrelated DashScope image override cannot redirect the Volcengine key',async()=>{
 const f=fixture(),p=createProvider(f.cloud,{...f.env,MAKEOVER_IMAGE_ENDPOINT:'https://example.com/old',DASHSCOPE_BASE_URL:'https://workspace.aliyuncs.com/compatible-mode/v1/'},f.transport);
 await p.generate(f.task);assert.equal(f.calls[0].url,endpoint);
});
