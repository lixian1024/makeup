const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const {decodePhoto,detect,renderReports,renderReviewReport}=require('../cloudfunctions/beautyV3/diagnosis-report');
const sections={overall:{summary:'原照里的面部线条',items:[{title:'观察',detail:'测试文案：只描述当前原照。'}]},features:{summary:'五官观察',items:[{title:'眉眼',detail:'保留现有线条'},{title:'鼻唇',detail:'沿实际轮廓整理'}]},hair:{summary:'正面发型观察',items:[{title:'发顶',detail:'原有长度保持不变'},{title:'打理',detail:'轻抬发根'}]},color:{summary:'需要自然光复核',recommended:[{name:'灰蓝',hex:'#8899aa'}]}};
function image(){const c=createCanvas(800,1000),x=c.getContext('2d');x.fillStyle='#e4b5a2';x.fillRect(0,0,800,1000);return c.toBuffer('image/png');}
const geometry={width:800,height:1000,engine:'synthetic',landmarkCount:468,regions:{oval:[[250,300],[550,300],[570,500],[550,700],[250,700],[230,500]],eyeLeft:[[300,450],[350,450],[350,470],[300,470]],eyeRight:[[450,450],[500,450],[500,470],[450,470]],browLeft:[[290,410],[360,410]],browRight:[[440,410],[510,410]],nose:[[400,470],[400,560]],lips:[[365,610],[435,610]]}};
test('four reports use the supplied analysis and preserve a uniform source region through crop/resize',async()=>{
 const photo=await decodePhoto(image());
 const out=await renderReports(photo,sections,geometry);
 assert.deepEqual(out.map(r=>r.key),['overall','features','hair','color']);
 for(const r of out){const im=await loadImage(r.bytes);assert.equal(im.width,1408);assert.ok(im.height>=2048,'full-copy supplements may extend a report vertically');assert.ok(r.bytes.length>15000);}
 const im=await loadImage(out[0].bytes),c=createCanvas(1408,2048);c.getContext('2d').drawImage(im,0,0);
 assert.deepEqual([...c.getContext('2d').getImageData(100,1200,1,1).data],[228,181,162,255]);
});
test('feature report has a left-aligned ink heading on the plain report background',async()=>{
 const photo=await decodePhoto(image()),out=await renderReports(photo,sections,geometry);
 const report=await loadImage(out.find(r=>r.key==='features').bytes),canvas=createCanvas(1408,2048),ctx=canvas.getContext('2d');ctx.drawImage(report,0,0);
 assert.deepEqual([...ctx.getImageData(1250,110,1,1).data],[251,247,248,255]);
 const area=ctx.getImageData(68,74,250,125).data;let ink=0;
 for(let i=0;i<area.length;i+=4)if(area[i]===89&&area[i+1]===63&&area[i+2]===73)ink++;
 assert.ok(ink>100,'heading text must begin at the left content edge');
});
test('no detected face never produces a sample or manually positioned contour',async()=>{
 const photo=await decodePhoto(image());await assert.rejects(detect(photo),/正脸|人脸/);
});
test('invalid or oversized image rejects before any model inference',async()=>{
 await assert.rejects(decodePhoto(Buffer.from('not image')),/照片|图片/);
 await assert.rejects(decodePhoto(Buffer.alloc(10*1024*1024+1)),/10MB|照片|图片/);
});
test('cloud runtime initializes without browser navigator or document globals',()=>{
 const {execFileSync}=require('node:child_process');
 const out=execFileSync(process.execPath,['-e',"delete global.navigator;delete global.document;require('./cloudfunctions/beautyV3/diagnosis-report').runtimeCheck().then(r=>console.log(r.available)).catch(e=>{console.error(e.message);process.exitCode=1;})"],{cwd:require('path').resolve(__dirname,'..'),encoding:'utf8'});
 assert.match(out,/true/);
});

test('color and makeup review reports compose the same supplied photograph without repainting it', async()=>{
 const photo=await decodePhoto(image());
 const reports=await renderReports(photo,sections,geometry);
 const color=reports.find(row=>row.key==='color');
 assert.ok(color,'color must have its own image report');
 const review=await renderReviewReport(photo,{summary:'仅用于验证排版',good:[{title:'眉眼',detail:'可见边缘清晰'}],improve:[{title:'边缘晕染',detail:'用干净刷子少量多次柔化边缘'}]},geometry);
 assert.equal(review.key,'review');
 for(const report of [color,review]){
  const im=await loadImage(report.bytes);assert.equal(im.width,1408);assert.equal(im.height,2048);
  const c=createCanvas(1408,2048),ctx=c.getContext('2d');ctx.drawImage(im,0,0);
  assert.deepEqual([...ctx.getImageData(100,600,1,1).data],[228,181,162,255]);
 }
});
test('long color and review text still produces one bounded readable report per module',async()=>{
 const photo=await decodePhoto(image()),long='请依据实际照片可见妆容，少量多次轻柔调整。'.repeat(70);
 const color={...sections.color,summary:long,undertone:long,makeup:[{title:'眼妆',detail:long}],outfit:[{title:'穿搭',detail:long}],avoid:[{name:'谨慎色',hex:'#FF3300'}]};
 const out=await renderReports(photo,{...sections,color},geometry);
 assert.ok(out.find(row=>row.key==='color').bytes.length>15000);
 const review=await renderReviewReport(photo,{summary:long,good:Array.from({length:12},()=>({title:'保留',detail:long})),improve:Array.from({length:12},()=>({title:'调整',detail:long}))},geometry);
 assert.ok(review.bytes.length>15000);
});
