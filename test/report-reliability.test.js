const test=require('node:test'),assert=require('node:assert/strict');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
const {Page}=require('../cloudfunctions/beautyV3/report-page');
const {createCanvas}=require('@napi-rs/canvas');
const source={width:800,height:1000,image:createCanvas(800,1000)};
const checkCloud={downloadFile:async()=>({fileContent:Buffer.from([255,216,0])}),getTempFileURL:async()=>({fileList:[{tempFileURL:'https://example.test/source.jpg'}]})};

test('photo checks migrate a stale qwen3.6-plus environment to the requested max model',async()=>{
 let model;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic',QWEN_MODEL:'qwen3.6-plus'},async(_url,body)=>{model=body.model;return {choices:[{message:{content:'{"passed":true,"message":"清晰"}'}}]};});
 assert.equal((await p.check('cloud://test/source',{type:'diagnosis',title:'分析'})).passed,true);
 assert.equal(model,'qwen3.8-max');
});
test('a transient rate limit can recover without starting another task or changing the total deadline',async()=>{
 let calls=0;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic'},async()=>{calls++;if(calls===1)throw Object.assign(new Error('rate limited'),{statusCode:429});return {choices:[{message:{content:'{"passed":true,"message":"清晰"}'}}]};});
 assert.equal((await p.check('cloud://test/source',{type:'diagnosis',title:'分析'})).passed,true);assert.equal(calls,2);
});
test('a truncated JSON response gets one bounded fresh response rather than a partial report',async()=>{
 let calls=0;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic'},async()=>({choices:[{message:{content:++calls===1?'{"passed":':'{"passed":true,"message":"清晰"}'}}]}));
 assert.equal((await p.check('cloud://test/source',{type:'diagnosis',title:'分析'})).passed,true);assert.equal(calls,2);
});
test('an authentication failure is not retried as if it were temporary',async()=>{
 let calls=0;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic'},async()=>{calls++;throw Object.assign(new Error('access denied'),{statusCode:401});});
 await assert.rejects(p.check('cloud://test/source',{type:'diagnosis',title:'分析'}),/access denied/);assert.equal(calls,1);
});
test('long report copy remains readable in the image rather than silently ending at an ellipsis',()=>{
 const p=new Page(source,{}),copy='第一条建议保留原有轮廓。第二条建议少量多次晕染。第三条建议在自然光下检查颜色。';
 const drawn=[],original=p.text.bind(p);p.text=(x,y,value,...args)=>{drawn.push(String(value));return original(x,y,value,...args);};
 p.block([68,100,240,62],copy,26);p.bytes();
 assert.ok(!drawn.some(line=>line.includes('…')));assert.ok(drawn.join('').includes(copy));assert.ok(p.canvas.height>2048);
});
test('diagnosis content drops unsupported profile/vein claims, fills explicit unknown regions and corrects swatch names',()=>{
 const {normalizeDiagnosis}=require('../cloudfunctions/beautyV3/report-content');
 const raw={overall:{summary:'面部线条可见。',items:[{title:'建议',detail:'保留现有分缝。'}]},features:{summary:'轮廓可见。骨相优越。',items:[{title:'鼻部',detail:'鼻翼轮廓清楚。侧面立体感强。'}]},hair:{summary:'短发自然侧分。',items:[{title:'发顶',detail:'发顶有少量蓬松。'}]},color:{summary:'受暖光影响，需复核。',undertone:'中性偏暖，未见明显青紫血管色。',recommended:[{name:'电光蓝',hex:'#00FFFF'},{name:'暖灰',hex:'#808080'}]}};
 const safe=normalizeDiagnosis(raw);
 assert.doesNotMatch(JSON.stringify(safe),/骨相优越|侧面立体感强|青紫血管/);
 assert.ok(safe.features.items.find(row=>/鼻/.test(row.title)).detail.includes('鼻翼轮廓清楚'));
 assert.ok(safe.hair.items.some(row=>/两侧/.test(row.title)&&/不足|无法|未获得/.test(row.detail)));
 assert.equal(safe.overall.items.length,2);
 assert.equal(safe.color.recommended[0].name,'青色');assert.equal(safe.color.recommended[1].name,'中性灰');
});
test('a hair tutorial cannot present makeup steps as a haircut or imply heat tools add length',()=>{
 const {normalizeTutorial}=require('../cloudfunctions/beautyV3/report-content');
 const safe=normalizeTutorial('hair',{summary:'中分直发与豆沙唇。',steps:[{title:'整理发尾',tools:'梳子、直板夹',action:'整理发尾，长度修剪至锁骨位置。'},{title:'眼妆',tools:'眼影',action:'加深眼尾。'},{title:'唇妆',tools:'口红',action:'涂豆沙红。'}]});
 assert.doesNotMatch(JSON.stringify(safe),/豆沙|眼妆|唇妆|口红/);
 assert.ok(safe.steps.some(row=>/留长|接发|假发/.test(row.action)));
 assert.ok(safe.steps.some(row=>/长度足够|现有长度/.test(row.action)));
});
test('makeup review excludes hair conclusions instead of contradicting the diagnosis hair report',()=>{
 const {normalizeReview}=require('../cloudfunctions/beautyV3/report-content');
 const safe=normalizeReview({summary:'眼线清楚。发型稍贴头皮，需增加蓬松度。',good:[{title:'底妆',detail:'底妆均匀。'}],improve:[{title:'颅顶蓬松',detail:'吹风机逆发根吹蓬。'},{title:'眼妆',detail:'用干净刷子柔化边缘。'}]});
 assert.doesNotMatch(JSON.stringify(safe),/头皮|发根|颅顶|吹风/);assert.equal(safe.improve.length,1);
});
test('a parseable response with no passed boolean cannot count as a photo check',async()=>{
 let calls=0;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic'},async()=>({choices:[{message:{content:++calls===1?'{}':'{"passed":true,"message":"清晰"}'}}]}));
 assert.equal((await p.check('cloud://test/source',{type:'diagnosis',title:'分析'})).passed,true);assert.equal(calls,2);
});
test('temporary failures stop after two attempts without exposing any partial photo check',async()=>{
 let calls=0;const p=createProvider(checkCloud,{DASHSCOPE_API_KEY:'synthetic'},async()=>{calls++;throw Object.assign(new Error('temporary'),{statusCode:503});});
 await assert.rejects(p.check('cloud://test/source',{type:'diagnosis',title:'分析'}),/temporary/);assert.equal(calls,2);
});
test('normalization cannot turn missing source analysis modules into a completed report',()=>{
 const {normalizeDiagnosis}=require('../cloudfunctions/beautyV3/report-content');
 assert.throws(()=>normalizeDiagnosis({color:{recommended:[{name:'灰蓝',hex:'#8899AA'}]}}),/缺少|不完整/);
});
test('the allowed five hair instructions all survive the feasibility guard',()=>{
 const {normalizeTutorial}=require('../cloudfunctions/beautyV3/report-content');
 const steps=['分区梳理','确认长度','吹干头发','整理发尾','定型复查'].map(title=>({title,tools:'梳子',action:title+'，保持自然发丝。'}));
 const safe=normalizeTutorial('hair',{summary:'直发打理',steps});
 assert.ok(safe.steps.some(row=>row.title==='定型复查'));assert.ok(safe.steps.length>=5);
});
test('generic makeup tutorial titles cannot hide hair-only actions or tools',()=>{
 const {normalizeTutorial}=require('../cloudfunctions/beautyV3/report-content');
 const safe=normalizeTutorial('makeup',{summary:'自然妆面。用吹风机抬起发根。',steps:[{title:'整理造型',tools:'吹风机',action:'逆发根吹蓬。'},{title:'唇色',tools:'口红',action:'沿原唇线薄涂。'}]});
 assert.doesNotMatch(JSON.stringify(safe),/吹风机|发根/);assert.equal(safe.steps.length,1);
});
test('swatch labels are derived from the actual RGB instead of inconsistent model prose',()=>{
 const {normalizeDiagnosis}=require('../cloudfunctions/beautyV3/report-content');
 const part={summary:'可见轮廓',items:[{title:'眉眼',detail:'自然线条'}]};
 const safe=normalizeDiagnosis({overall:part,features:part,hair:part,color:{summary:'需要自然光复核',recommended:[{name:'雾霾蓝',hex:'#6A5ACD'}]}});
 assert.equal(safe.color.recommended[0].name,'蓝紫色');
});

test('all text configurations are fixed to Max including obsolete or custom overrides',()=>{
 const {textModel}=require('../cloudfunctions/beautyV3/text-model');
 assert.equal(textModel({QWEN_MODEL:'qwen3.8-flash'}),'qwen3.8-max');
 assert.equal(textModel({QWEN_MODEL:'custom-model'}),'qwen3.8-max');
});
test('overflow cards retain an opening observation before directing the reader to full advice',()=>{
 const p=new Page(source,{}),drawn=[],original=p.text.bind(p);
 p.text=(x,y,value,...args)=>{drawn.push(String(value));return original(x,y,value,...args);};
 p.block([68,100,240,94],'眉眼轮廓清晰，眉尾可轻补，眼影沿睫毛根部少量晕染并检查左右深浅。'.repeat(4),26);
 assert.ok(drawn[0].includes('眉眼轮廓'));assert.ok(drawn.some(line=>line.includes('补充说明')));
});
test('a wash and blow-dry instruction does not get reordered to dry before washing',()=>{
 const {normalizeTutorial}=require('../cloudfunctions/beautyV3/report-content');
 const out=normalizeTutorial('hair',{summary:'现有长度打理',steps:[{title:'顺直',tools:'直板夹',action:'洗净吹干后，使用隔热喷雾，再用直板夹顺着现有发束整理。'}]});
 const row=out.steps.find(s=>s.title==='顺直');assert.ok(row.action.startsWith('洗净吹干后'));assert.doesNotMatch(row.action,/完全干燥.*洗净/);
});

test('flat iron aliases also require dry hair and thermal protection before the first heat instruction',()=>{
 const {normalizeTutorial}=require('../cloudfunctions/beautyV3/report-content');
 for(const tool of ['平板夹','夹板']){
  const out=normalizeTutorial('hair',{summary:'顺直整理',steps:[{title:'顺直',tools:tool,action:'先喷隔热产品，再用'+tool+'从发束中段顺着整理。'}]});
  assert.match(out.steps.find(s=>s.title==='顺直').action,/头发完全干燥/);
 }
});

test('near-neutral base swatches are named white or gray instead of orange',()=>{
 const {normalizeDiagnosis}=require('../cloudfunctions/beautyV3/report-content');
 const {assembleDiagnosis}=require('../cloudfunctions/beautyV3/evidence-report');
 const {fixture}=require('./fixtures/evidence-report');
 const out=normalizeDiagnosis(assembleDiagnosis(fixture()));
 assert.deepEqual(out.color.base.slice(0,3).map(s=>s.name),['暖白色','浅暖灰','暖灰']);
});

test('dark orange-hue swatches use recognizable brown names',()=>{
 const {normalizeDiagnosis}=require('../cloudfunctions/beautyV3/report-content');
 const {assembleDiagnosis}=require('../cloudfunctions/beautyV3/evidence-report');
 const {fixture}=require('./fixtures/evidence-report');const raw=fixture();raw.c.p=['#8B4513','#D2691E','#2F4F4F','#696969','#F5F5DC','#A52A2A'];
 const out=normalizeDiagnosis(assembleDiagnosis(raw));assert.deepEqual(out.color.recommended.slice(0,2).map(s=>s.name),['棕色','棕色']);
});
