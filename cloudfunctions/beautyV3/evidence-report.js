// One visual observation per slot. These checks bound claims; they cannot prove a model saw correctly.
const FACE=['脸型轮廓','眉眼','鼻部','唇部','下颌下巴'];
const HAIR=['额前分缝','发顶','两侧','颈肩或发尾'];
const UNOBSERVABLE=/鼻梁.{0,6}(高|低|挺|立体)|鼻头立体|鼻骨|骨相|软组织|太阳穴凹陷|头骨|后脑|侧面|侧颜|血管|气质|性格|年龄|皮相|消肿|双下巴|显病态|攻击性|高颅顶|头脸比|五官比例|比例协调|整体架构|妆容可塑性|未见.{0,8}(卡粉|起皮|毛孔|脱妆|斑驳)|无.{0,5}(卡粉|起皮|脱妆|斑驳)|黄昏|百分之|十分之一|\d\s*[:：%％倍]|\d+\s*(毫米|厘米|cm|mm)/i;
const GENERIC=/^(?:五官|整体|比例|分布)?(?:协调|均衡|自然|柔和|高级|清透|好看|流畅|适中|稳定|清晰|可见|圆润|干净|轮廓|线条|。|，|、|\s)+$/;
const unknown='依据不足：本次未获得该部位可核验的观察与建议，不作具体判断；可补充清晰近照后复核。';
const validText=value=>typeof value==='string'&&value.trim().length>=5&&value.trim().length<=220&&!UNOBSERVABLE.test(value)&&!GENERIC.test(value.trim());
const observation=value=>typeof value==='string'?value.split(/[，。；！？;\n]/).map(s=>s.trim()).filter(s=>validText(s)&&!/前突|后缩|比例|厚度|厚薄|适中|发量|密度|塌陷|齐平/.test(s)).join('，'):'';
const precision=/(?:\d+(?:\.\d+)?|[一二三四五六七八九十两半]+)\s*(?:毫米|厘米|公分|cm|mm|分钟|秒|℃|°C|摄氏度)/i;
const noPrecision=value=>(value.match(/[^，。！？；;\n]+[，。！？；;\n]?/g)||[]).filter(s=>!precision.test(s)).join('').trim();
const end=value=>/[。！？]$/.test(value)?value:value+'。';
function pair(title,row){
 if(!Array.isArray(row)||row.length!==2)throw new Error('报告证据格式不完整');
 const seen=observation(row[0]);
 const uncertain=/无法|不能|看不清|未能|不清晰|不够清晰|不足|不确定|难以|难判断|待确认|待补拍/;
 const noseOutOfScope=title==='鼻部'&&(!/鼻翼|鼻周/.test(seen)||/鼻梁|山根|立体|高挺/.test(row[1]||''));
 // A partly occluded lower face cannot ground structural contour/shading advice.
 const occlusionClaim=seen.replace(/(?:没有|未|不曾|无|不被|不受)(?:被|受)?[^，。；但!?！？]{0,8}?(?:遮挡|遮住|挡住)/g,'');
 const chinOccluded=title==='下颌下巴'&&/遮挡|遮住|挡住/.test(occlusionClaim);
 if(!seen||uncertain.test(seen)||noseOutOfScope||chinOccluded)return {title,detail:unknown,known:false};
 let action=typeof row[1]==='string'?noPrecision(row[1]):'';
 if(!validText(action))action='';
 if(HAIR.includes(title)&&/直板夹|卷发棒|夹直|扣卷/.test(action)&&!/完全干燥/.test(action))action='仅在头发完全干燥并使用隔热产品后，'+action;
 return {title,observation:seen,action,known:Boolean(action)&&!uncertain.test(action),detail:'可见：'+end(seen)+(action?'尝试：'+end(action):'本次没有可核验的调整建议，可先保留现状。')};
}
function slots(values,titles){
 if(!Array.isArray(values)||values.length!==titles.length)throw new Error('报告证据部位不完整');
 return titles.map((title,i)=>pair(title,values[i]));
}
const visible=rows=>rows.filter(row=>row.observation).map(row=>row.title+'：'+end(row.observation)).join('');
const items=rows=>rows.map(({title,detail})=>({title,detail}));
function colorAdvice(values,count){
 if(!Array.isArray(values)||values.length!==count)throw new Error('配色证据与建议不完整');
 return values.map((row,i)=>{
  if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!validText(row[1]))throw new Error('配色建议缺少可执行内容');
  if(/季型|春型|夏型|秋型|冬型|暖调肤色|冷调肤色|显白|显黑|远离|不适合/.test(row[1]))throw new Error('试色建议包含未校准的肤色判断');
  let detail=row[1].replace(/#[\da-f]{6}/gi,'').replace(/blending brush/gi,'晕染刷').trim();
  if(count===2)detail=detail.split(/观察|测试|对比测试/)[0].replace(/[，。；,;]+$/,'')+'；在同一光线下与原照配色比较，再按个人喜好选择。';
  return {title:count===3?['眼影','腮红','唇色'][i]:['方案 A','方案 B'][i],detail:'试色方案：'+end(detail)};
 });
}
function assembleDiagnosis(raw){
 const face=slots(raw?.f,FACE),hair=slots(raw?.h,HAIR),color=raw?.c;
 if(face.filter(r=>r.known).length<3||hair.filter(r=>r.known).length<2)throw new Error('可核验的报告证据不足，请补充清晰照片');
 if(!validText(color?.o)||/肤色|季型|暖秋|冷冬|春型|夏型|秋型|冬型|偏暖|偏冷/.test(color.o))throw new Error('色彩观察证据不足');
 const palette=Array.isArray(color.p)?[...new Set(color.p.filter(hex=>typeof hex==='string'&&/^#[\da-f]{6}$/i.test(hex)).map(hex=>hex.toUpperCase()))]:[];
 if(palette.length!==6)throw new Error('试色色板不完整');
 const f=face.find(row=>row.known),h=hair.find(row=>row.known);
 return {
  overall:{summary:'原照观察：'+end(f.observation)+end(h.observation)+'以下建议对应可见部位，未观察到的结构不作结论。',items:[{title:'妆容试法',detail:f.detail},{title:'发型试法',detail:h.detail}]},
  features:{summary:visible(face.slice(0,2))+'正面照片不用于判断骨骼高度或侧面结构。',items:items(face)},
  hair:{summary:visible(hair.slice(0,2))+'被遮挡的长度与后部结构不作推断。',items:items(hair)},
  color:{summary:'原照可见：'+end(color.o.trim())+'照片未校准，无法确定肤色冷暖或季型；下列是搭配试色方案。',confidence:'低：光线、妆容与衣物反光未经校准',undertone:'无法确认，需自然光下对照试色',lightness:'曝光与底妆影响，无法确认本征肤色',saturation:'无法确认个人色彩饱和倾向',contrast:'仅参考原照发色与衣着的明暗组合',
   base:['#F1ECE5','#D5CFC7','#A8A29B','#787875','#4B4C4E','#242529'].map(hex=>({name:'基础对照色',hex})),
   recommended:palette.map(hex=>({name:'候选试色',hex})),avoid:['#FF1493','#00E5FF','#FFD500'].map(hex=>({name:'高饱和对照色',hex})),
   makeup:colorAdvice(color.m,3),outfit:colorAdvice(color.w,2),items:[{title:'复核方法',detail:'在同一自然散射光下，将候选色与高饱和对照色放在面旁比较；以个人喜好和实际试色为准，不据原照排斥某一类颜色。'}]},
 };
}
function assembleReview(raw){
 if(!Array.isArray(raw?.r)||raw.r.length<2||raw.r.length>3)throw new Error('妆后点评证据不完整');
 const rows=raw.r.map(row=>{
  if(!Array.isArray(row)||row.length!==3||typeof row[0]!=='string')throw new Error('妆后点评证据格式不完整');
  if(!['眉眼','眉部','眼部','唇部','底妆','腮红'].includes(row[0]))throw new Error('妆后点评部位无效');
  return pair(row[0],row.slice(1));
 }).filter(row=>row.known&&!/发型|发根|头发|颅顶/.test(row.title+' '+row.detail));
 if(rows.length<2)throw new Error('妆后点评有效观察证据不足');
 return {summary:'当前可见：'+rows.map(row=>row.title+'：'+end(row.observation)).join('')+'照片清晰度不足以确认细小肤质或脱妆情况；下列是可选调整，不代表必须修正。',good:rows.map(row=>({title:row.title,detail:'可见：'+end(row.observation)})),improve:rows.map(row=>({title:row.title+'试法',detail:'依据：'+end(row.observation)+'尝试：'+end(row.action)}))};
}
module.exports={assembleDiagnosis,assembleReview};
