const test=require('node:test'),assert=require('node:assert/strict');
const {assembleDiagnosis,assembleReview}=require('../cloudfunctions/beautyV3/evidence-report');
const {fixture}=require('./fixtures/evidence-report');
test('every visible feature keeps its own observation and actionable advice',()=>{
 const out=assembleDiagnosis(fixture());assert.equal(out.features.items.length,5);assert.equal(out.hair.items.length,4);
 assert.match(out.features.items[1].detail,/可见：眉尾颜色比眉头浅/);assert.match(out.features.items[1].detail,/尝试：用同色眉笔仅补眉尾空隙/);
 assert.match(out.overall.summary,/脸颊外缘较圆/);assert.doesNotMatch(JSON.stringify(out),/五官协调|气质|骨相优越/);
});
test('unclear observations never license a specific face diagnosis or instruction',()=>{
 const raw=fixture();raw.f[2]=[null,'鼻梁高挺，涂珠光鼻影'];const out=assembleDiagnosis(raw);
 assert.match(out.features.items[2].detail,/依据不足/);assert.doesNotMatch(out.features.items[2].detail,/高挺|珠光/);
});
test('unsupported morphology, numerical claims and stock praise are withheld with an explicit reason',()=>{
 const raw=fixture();raw.f[2]=['鼻梁高度适中，骨相优越','修容改善比例1:1'];raw.h[1]=['太阳穴凹陷','制造高颅顶显脸小'];
 const out=assembleDiagnosis(raw);assert.doesNotMatch(JSON.stringify(out),/鼻梁高度适中|骨相优越|1:1|太阳穴凹陷|高颅顶/);assert.match(out.features.items[2].detail,/依据不足/);
});
test('missing modules, wrong slot counts or mostly unusable evidence fail instead of paid boilerplate',()=>{
 assert.throws(()=>assembleDiagnosis({}),/证据|不完整/);
 const raw=fixture();raw.f.pop();assert.throws(()=>assembleDiagnosis(raw),/证据|不完整/);
 const empty=fixture();empty.f=empty.f.map(()=>[null,null]);assert.throws(()=>assembleDiagnosis(empty),/证据|不足/);
});
test('a single uncalibrated photo cannot produce a season or skin undertone certainty',()=>{
 const raw=fixture();raw.c.season='暖秋型';raw.c.undertone='暖调';const out=assembleDiagnosis(raw);
 assert.match(out.color.undertone,/无法确认/);assert.match(out.color.summary,/试色/);assert.match(out.color.summary,/未校准/);assert.doesNotMatch(JSON.stringify(out),/暖秋型|暖调/);
 assert.equal(out.color.recommended.length,6);assert.match(out.color.confidence,/低/);
});
test('a palette with malformed or too few distinct colors is not invented by the renderer',()=>{
 const raw=fixture();raw.c.p=['#000000','#000000','fake'];assert.throws(()=>assembleDiagnosis(raw),/试色|色板/);
});
test('review separates a visible observation from an optional adjustment without inventing skin texture',()=>{
 const out=assembleReview({r:[['眉部','眉尾颜色较浅','可用眉笔仅补眉尾，再用螺旋刷梳开'],['唇部','唇缘较柔和','若想边界清晰，可沿原唇线薄涂后轻压边缘'],['底妆','未见任何卡粉与起皮','使用遮瑕完全遮住毛孔']]});
 assert.equal(out.good.length,2);assert.equal(out.improve.length,2);assert.doesNotMatch(JSON.stringify(out),/任何卡粉|完全遮住毛孔/);assert.match(out.summary,/清晰度/);
});

test('front-view evidence never claims chin projection, hair density or ideal size',()=>{
 const raw=fixture();raw.f[4]=['下巴底端线条圆润，无明显前突或后缩','用干净刷子柔化当前下颌边缘'];raw.h[1]=['发顶外缘呈弧线，发量分布均匀无局部塌陷','用低温风分区吹干，先保留现有外轮廓'];
 const out=assembleDiagnosis(raw);assert.doesNotMatch(JSON.stringify(out),/无明显前突|后缩|发量分布均匀|塌陷/);assert.match(out.features.items[4].detail,/底端线条圆润/);
});
test('all unknown evidence cannot be counted as known merely because a suggestion is nonempty',()=>{
 const raw=fixture();raw.f=raw.f.map(()=>['本图无法确认该部位细节','请补充清晰的无遮挡照片后再作判断']);raw.h=raw.h.map(()=>['本图无法确认该部位细节','请补充清晰的无遮挡照片后再作判断']);assert.throws(()=>assembleDiagnosis(raw),/证据不足/);
});
test('the color observation itself cannot inject a skin undertone or season',()=>{
 const raw=fixture();raw.c.o='原照肤色明显偏暖，属于暖秋季型';assert.throws(()=>assembleDiagnosis(raw),/色彩.*证据|未校准/);
});
test('nose evidence cannot smuggle in height synonyms or unrelated bridge advice',()=>{
 const raw=fixture();raw.f[2]=['鼻梁较高且鼻头立体','沿鼻梁薄扫珠光提亮并保持边界柔和'];const out=assembleDiagnosis(raw);assert.match(out.features.items[2].detail,/依据不足/);assert.doesNotMatch(JSON.stringify(out),/鼻梁较高|鼻头立体|珠光提亮/);
});
test('Chinese numeric precision is not presented as a calibrated face instruction',()=>{
 const out=assembleReview({r:[['眉部','眉尾颜色较浅且边缘柔和','用同色眉粉补眉尾，再沿毛流梳开'],['眼部','眼尾线条较细且颜色偏棕','贴睫毛根部画内眼线，眼尾平行拉出两毫米，用棉签柔化边缘']]});assert.doesNotMatch(JSON.stringify(out),/两毫米/);assert.match(out.improve[1].detail,/贴睫毛根部/);
});

test('a chin described as occluded does not license structural shading advice',()=>{
 const raw=fixture();raw.f[4]=['下巴底端呈圆弧，被围巾上缘遮挡下部轮廓','在下巴尖下方涂阴影，视觉上拉长下颌线条'];
 const out=assembleDiagnosis(raw);assert.match(out.features.items[4].detail,/依据不足/);assert.doesNotMatch(out.features.items[4].detail,/围巾|涂阴影|拉长/);
});

test('negated occlusion keeps visible chin evidence while later positive occlusion is still withheld',()=>{
 for(const phrase of ['无遮挡','未被遮挡','没有被围巾遮挡']){
  const raw=fixture();raw.f[2]=[null,null];raw.f[3]=[null,null];raw.f[4]=['下巴底端轮廓清晰'+phrase+'，边缘呈圆弧形','用干净刷子柔化当前下颌边缘'];
  const out=assembleDiagnosis(raw);assert.match(out.features.items[4].detail,/可见/);assert.doesNotMatch(out.features.items[4].detail,/依据不足/);
 }
 const mixed=fixture();mixed.f[4]=['上半部无遮挡，但下巴底端被围巾遮住','用阴影粉勾勒下巴边缘'];assert.match(assembleDiagnosis(mixed).features.items[4].detail,/依据不足/);
});
