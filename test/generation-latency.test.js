const test=require('node:test');
const assert=require('node:assert/strict');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==','base64');
const task={id:'t',openid:'alice',type:'portrait',fileID:'cloud://env/subject',template:{name:'写真',prompt:'保持本人五官，使用模板风格',referenceFileID:'cloud://env/template'}};
test('style editing downloads template and subject concurrently within the existing time budget',async()=>{
 const downloads=[];let imageRequest;
 const output=require('@napi-rs/canvas').createCanvas(864,1152).toBuffer('image/png');
 const cloud={downloadFile:({fileID})=>new Promise(resolve=>downloads.push({fileID,resolve})),uploadFile:async()=>({fileID:'cloud://env/result'}),deleteFile:async()=>{}};
 const provider=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic',ARK_API_KEY:'synthetic'},async(url,body,key,timeout)=>{imageRequest={url,body,timeout};return {data:[{b64_json:output.toString('base64')}]};});
 const pending=provider.generate({...task,type:'hair'});
 await new Promise(setImmediate);
 const concurrent=downloads.length;
 downloads.forEach(d=>d.resolve({fileContent:png}));
 await new Promise(setImmediate);downloads.forEach(d=>d.resolve({fileContent:png}));
 const result=await pending;
 assert.equal(concurrent,2);
 assert.equal(imageRequest.url,'https://ark.cn-beijing.volces.com/api/v3/images/generations');
 assert.equal(imageRequest.body.size,'864x1152');
 assert.ok(imageRequest.timeout<=35000);
 assert.equal(result.imageFileID,'cloud://env/result');
});
test('text analysis avoids hidden reasoning latency and bounds the request',async()=>{
 let request;
 const cloud={downloadFile:async()=>({fileContent:png}),uploadFile:async()=>({fileID:'cloud://env/beauty-results/alice/t-review.png'}),getTempFileURL:async()=>({fileList:[{tempFileURL:'https://storage.example/synthetic.png'}]})};
 const p=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic'},async(url,body,key,timeout)=>{request={body,timeout};return {choices:[{message:{content:JSON.stringify({r:[['眉部','眉尾颜色比眉头浅','用眉笔仅补眉尾，再梳开边界'],['唇部','原唇缘的颜色较柔和','沿原唇线薄涂，再在自然光下复查']]})}}]};},{decodePhoto:async()=>({width:800,height:1000}),detect:async()=>({}),renderReviewReport:async()=>({key:'review',title:'妆后点评报告',bytes:png})});
 const out=await p.generate({...task,type:'problem',mode:'after'});
 assert.equal(request.body.enable_thinking,false);
 assert.ok(request.timeout<=24000);
 assert.match(out.summary,/眉尾颜色比眉头浅/);
});

test('generation does not restart its time budget after an expired invocation deadline',async()=>{
 let downloads=0,modelCalls=0;
 const cloud={downloadFile:async()=>{downloads++;return {fileContent:png};}};
 const p=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic',ARK_API_KEY:'synthetic'},async()=>{modelCalls++;});
 await assert.rejects(p.generate(task,{deadline:Date.now()-1}),/等待时限/);
 assert.equal(downloads,0);assert.equal(modelCalls,0);
});


test('retired makeup review modes fail before any model request',async()=>{
 let modelCalls=0;
 const p=createProvider({}, {DASHSCOPE_API_KEY:'synthetic'}, async()=>{modelCalls++;});
 for(const mode of ['bare',undefined])
  await assert.rejects(p.generate({...task,type:'problem',mode}),/仅支持妆后点评/);
 assert.equal(modelCalls,0);
});
