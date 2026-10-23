const test=require('node:test'),assert=require('node:assert/strict');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
const {fixture:evidenceFixture}=require('./fixtures/evidence-report');
const {assembleDiagnosis}=require('../cloudfunctions/beautyV3/evidence-report');
const {validateResult}=require('../cloudfunctions/beautyV3/contracts');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==','base64');
function fixture(failAt=0){
 const task={type:'diagnosis',id:'t1',openid:'alice',fileID:'cloud://env/beauty-inputs/alice/source.jpg'};
 const raw={...evidenceFixture(),reports:[{key:'overall',imageFileID:'cloud://foreign/private.png'}],imageFileID:'cloud://foreign/private.png'};
 const files=new Map(),calls=[],removed=[];let uploads=0;
 const cloud={downloadFile:async()=>({fileContent:png}),getTempFileURL:async()=>({fileList:[{tempFileURL:'https://storage.example/source.jpg'}]}),uploadFile:async({cloudPath,fileContent})=>{uploads++;if(uploads===failAt)throw new Error('upload failed');const fileID='cloud://env/'+cloudPath;files.set(fileID,fileContent);return {fileID};},deleteFile:async({fileList})=>{removed.push(...fileList);fileList.forEach(f=>files.delete(f));return {fileList:fileList.map(fileID=>({fileID,status:0}))};}};
 const reporting={decodePhoto:async()=>({width:800,height:1000}),detect:async()=>({engine:'local-detector',landmarkCount:468}),renderReports:async(photo,analysis)=>{assert.equal(analysis.reports,undefined);assert.equal(analysis.imageFileID,undefined);return ['overall','features','hair','color'].map(key=>({key,title:key,bytes:png}));}};
 const provider=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic'},async(url,body)=>{calls.push({url,body});return {choices:[{message:{content:JSON.stringify(raw)}}]};},reporting);
 return {task,raw,provider,calls,files,removed,cloud};
}
test('diagnosis makes one text call and creates four owned, locally composed report files',async()=>{
 const f=fixture(),out=await f.provider.generate(f.task);
 assert.equal(f.calls.length,1);assert.ok(f.calls[0].url.endsWith('/chat/completions'));assert.equal(f.calls[0].body.max_tokens,1800);
 assert.deepEqual(out.reports.map(r=>r.key),['overall','features','hair','color']);
 assert.equal(out.imageFileID,'cloud://env/beauty-results/alice/t1-overall.png');
 assert.equal(f.files.size,4);assert.equal(out.geometry,undefined);
 const safe=validateResult('diagnosis',out,undefined,f.task);assert.equal(safe.reports.length,4);
 assert.deepEqual(f.provider.outputFiles(f.task),['overall','features','hair','color'].map(k=>'cloud://env/beauty-results/alice/t1-'+k+'.png'));
});
test('a partial report upload is reclaimed and never returned as completed',async()=>{
 const f=fixture(2);await assert.rejects(f.provider.generate(f.task),/upload/);
 assert.equal(f.files.size,0);assert.ok(f.removed.includes('cloud://env/beauty-results/alice/t1-overall.png'));
});
test('diagnosis contracts reject incomplete or foreign report manifests while retaining old text-only reports',()=>{
 const f=fixture(),raw=assembleDiagnosis(f.raw);
 assert.ok(validateResult('diagnosis',raw).overall.summary);
 const reports=['overall','features','hair'].map(key=>({key,imageFileID:'cloud://env/beauty-results/alice/t1-'+key+'.png'}));
 assert.throws(()=>validateResult('diagnosis',{...raw,reports:reports.slice(0,2)},undefined,f.task),/报告/);
 assert.throws(()=>validateResult('diagnosis',{...raw,reports:reports.map(r=>({...r,imageFileID:r.imageFileID.replace('/alice/','/bob/')}))},undefined,f.task),/报告|路径/);
});
test('unsupported numerical or morphological observations do not become paid measured facts',async()=>{
 const f=fixture();f.raw.f[2]=['鼻梁高度适中，比例1:1','高光提亮鼻梁'];
 const out=await f.provider.generate(f.task);
 assert.equal(f.calls.length,1);assert.equal(f.files.size,4);
 assert.match(out.features.items[2].detail,/依据不足/);assert.doesNotMatch(JSON.stringify(out),/鼻梁高度适中|比例1:1/);
 assert.ok(validateResult('diagnosis',out,undefined,f.task).reports);
});
test('a response containing only unsupported numeric claims cannot become a paid boilerplate report',async()=>{
 const f=fixture();f.raw.f=f.raw.f.map(()=>['比例1:1','修容调整比例']);
 await assert.rejects(f.provider.generate(f.task),/证据不足/);assert.equal(f.calls.length,1);assert.equal(f.files.size,0);
});

test('layered v2 reports retain trial color advice and never assert uncalibrated skin undertones',async()=>{
 const f=fixture(),out=await f.provider.generate(f.task);assert.equal(out.reportVersion,'layered-v2');
 const safe=validateResult('diagnosis',out,undefined,f.task);assert.match(safe.color.undertone,/无法确认/);assert.match(safe.color.makeup[0].detail,/试色方案/);
 assert.throws(()=>validateResult('diagnosis',{...out,reports:out.reports.slice(0,3)},undefined,f.task),/报告/);
});
test('fourth page upload failure reclaims every already uploaded diagnosis page',async()=>{
 const f=fixture(4);await assert.rejects(f.provider.generate(f.task),/upload/);assert.equal(f.files.size,0);assert.equal(f.removed.length,3);
});
function reviewFixture(){
 const files=[],removed=[],requests=[];
 const task={id:'review1',openid:'alice',type:'problem',mode:'after',fileID:'cloud://env/beauty-inputs/alice/source.jpg'};
 const cloud={downloadFile:async()=>({fileContent:png}),getTempFileURL:async()=>({fileList:[{tempFileURL:'https://storage.example/source.jpg'}]}),uploadFile:async({cloudPath})=>{const fileID='cloud://env/'+cloudPath;files.push(fileID);return {fileID};},deleteFile:async({fileList})=>removed.push(...fileList)};
 const raw={r:[['眉部','眉尾颜色比眉头浅','可用同色眉笔补眉尾，再梳开边界'],['唇部','原唇线的边缘较柔和','若希望边界清晰，可沿原唇线薄涂唇膏']],imageFileID:'cloud://foreign/private.png',reports:[{key:'review',imageFileID:'cloud://foreign/private.png'}]};
 const reporting={decodePhoto:async()=>({width:800,height:1000}),detect:async()=>({engine:'local'}),renderReviewReport:async(photo,result)=>{assert.equal(result.reports,undefined);return {key:'review',title:'妆后点评报告',bytes:png};}};
 const provider=createProvider(cloud,{DASHSCOPE_API_KEY:'synthetic'},async(url,body)=>{requests.push(body);return {choices:[{message:{content:JSON.stringify(raw)}}]};},reporting);
 return {task,provider,files,removed,requests};
}
test('makeup review creates one owned image report with a single analysis request',async()=>{
 const f=reviewFixture(),out=await f.provider.generate(f.task);
 assert.equal(f.requests.length,1);assert.equal(out.imageFileID,'cloud://env/beauty-results/alice/review1-review.png');
 assert.equal(out.reportVersion,'review-v1');assert.equal(out.reports.length,1);
 const safe=validateResult('problem',out,undefined,f.task);assert.equal(safe.reports[0].key,'review');
 assert.deepEqual(f.provider.outputFiles(f.task),['cloud://env/beauty-results/alice/review1-review.png']);
 assert.throws(()=>validateResult('problem',{...out,reports:[{key:'review',imageFileID:'cloud://env/beauty-results/bob/review1-review.png'}]},undefined,f.task),/报告|路径/);
 assert.throws(()=>validateResult('problem',{...out,reports:[]},undefined,f.task),/报告/);
});

test('unverified skin color claims cannot enter a trial palette report',async()=>{
 const f=fixture();f.raw.c.m[0][1]='暖调肤色适合远离冷色，涂暖棕眼影显白';
 await assert.rejects(f.provider.generate(f.task),/未校准/);assert.equal(f.files.size,0);assert.equal(f.calls.length,1);
});
test('diagnosis can ground feature observations in an independently cropped source face without another model call',async()=>{
 const f=fixture();
 // Native preprocessing is exercised separately; verify the production provider includes its evidence.
 const cropped='data:image/png;base64,c291cmNlLWZhY2U=';
 const p=createProvider(f.cloud,{DASHSCOPE_API_KEY:'synthetic'},async(url,body)=>{f.calls.push({url,body});return {choices:[{message:{content:JSON.stringify(f.raw)}}]};},{decodePhoto:async()=>({}),detect:async()=>({engine:'local'}),faceEvidence:async()=>cropped,renderReports:async()=>['overall','features','hair','color'].map(key=>({key,bytes:png}))});
 await p.generate(f.task);const content=f.calls[0].body.messages[0].content;assert.equal(content.filter(c=>c.image_url).length,2);assert.equal(content[1].image_url.url,cropped);assert.equal(f.calls.length,1);
});
