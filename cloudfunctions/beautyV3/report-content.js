// Guard the current task's observable scope. Unknown fields stay explicitly unknown.
const {validateResult}=require('./contracts');
const UNSUPPORTED=/侧面|侧颜|后脑|血管|骨相优越|皮相|软组织堆积|性格|气质[清冷温柔甜美高级]/;
const HAIR=/头发|发型|发根|发顶|头顶|头皮|颅顶|刘海|接发|假发|吹风|烫发|染发/;
const PRECISE=/(?:\d+(?:\.\d+)?|[一二三四五六七八九十两半]+)\s*(?:毫米|厘米|公分|cm|mm|分钟|秒|℃|°C|摄氏度)/i;
const removePrecision=v=>typeof v==='string'?(v.match(/[^，。！？；;\n]+[，。！？；;\n]?/g)||[]).filter(s=>!PRECISE.test(s)).join('').trim():'';
const MAKEUP=/底妆|粉底|眉妆|眉笔|化妆|彩妆|眼妆|眼影|眼线|睫毛|腮红|修容|唇妆|口红|唇膏|豆沙唇/;
const clean=(v,exclude=UNSUPPORTED)=>typeof v==='string'?(v.match(/[^。！？；;\n]+[。！？；;\n]?/g)||[]).filter(s=>!exclude.test(s)).join('').trim():'';
const rows=value=>Array.isArray(value)?value.filter(row=>row&&typeof row==='object').map(row=>({title:clean(row.title||row.area),detail:clean(row.detail||row.action)})).filter(row=>row.title&&row.detail):[];
function swatch(row){
 if(!row||!/^#[0-9a-f]{6}$/i.test(row.hex))return null;
 const hex=row.hex.toUpperCase(),rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min,lightness=(max+min)/510;
 let name;
 if(max<30)name='黑色';
 else if(min>235)name='白色';
 else if(delta<12)name='中性灰';
 else if(delta<24){
  const tone=rgb[0]-rgb[2]>=8?'暖':rgb[2]-rgb[0]>=8?'冷':'';
  name=lightness>.9?tone+'白色':(lightness>.75?'浅':lightness<.4?'深':'')+tone+'灰';
 }
 else{
  let hue=max===rgb[0]?60*((rgb[1]-rgb[2])/delta%6):max===rgb[1]?60*((rgb[2]-rgb[0])/delta+2):60*((rgb[0]-rgb[1])/delta+4);hue=(hue+360)%360;
  const base=hue<15||hue>=345?'红':hue<40?'橙':hue<70?'黄':hue<100?'黄绿':hue<165?'绿':hue<195?'青':hue<245?'蓝':hue<290?'蓝紫':'紫红';
  const saturation=delta/255/(1-Math.abs(2*lightness-1));
  name=hue>=15&&hue<45&&lightness<.5&&max<230?(lightness<.25?'深棕色':'棕色'):(lightness<.25?'深':lightness>.8?'浅':saturation<.3?'灰':'')+base+'色';
 }
 return {name,hex};
}
function normalizeDiagnosis(raw){
 // Do not convert a missing source module into a paid page of placeholders.
 validateResult('diagnosis',raw);
 const out={...raw};
 for(const key of ['overall','features','hair','color']){
  const part=raw[key]||{};out[key]={...part,summary:clean(part.summary)||'本次照片没有足够依据，请补充清晰照片复核。',items:rows(part.items)};
 }
 if(out.overall.items.length===1)out.overall.items.push({title:'分步复核',detail:'每次只调整一项妆发细节，再在自然光下对照原照确认。'});
 const required={features:[['脸型轮廓',/脸|轮廓/],['眉眼',/眉|眼/],['鼻部',/鼻/],['唇部',/唇/],['下颌下巴',/下颌|下巴/]],hair:[['额前分缝',/刘海|额前|分缝/],['发顶',/发顶|头顶|顶部/],['两侧',/两侧|脸旁/],['颈肩或发尾',/颈肩|发尾/]]};
 for(const [key,slots] of Object.entries(required)){
  const available=out[key].items;
  if(!available.length)throw new Error('面部报告缺少有效部位观察');
  out[key].items=slots.map(([title,pattern])=>available.find(row=>pattern.test(row.title))||{title,detail:'本次未获得该部位的可靠观察，请补充清晰照片复核。'});
 }
 const color=out.color;
 for(const field of ['confidence','undertone','lightness','saturation','contrast'])color[field]=clean(color[field])||'当前照片不足以可靠判断，请在自然光下复核。';
 for(const field of ['base','recommended','avoid'])color[field]=(Array.isArray(color[field])?color[field]:[]).map(swatch).filter(Boolean);
 color.makeup=rows(color.makeup);color.outfit=rows(color.outfit);
 return out;
}
function normalizeReview(raw){
 const out={...raw,summary:clean(clean(raw.summary),HAIR),good:rows(raw.good).filter(row=>!HAIR.test(row.title+' '+row.detail)),improve:rows(raw.improve).filter(row=>!HAIR.test(row.title+' '+row.detail))};
 if(!out.summary||!out.improve.length)throw new Error('妆后点评缺少有效彩妆建议，请重新检查照片');
 return out;
}
function normalizeTutorial(type,raw){
 const steps=Array.isArray(raw.steps)?raw.steps.filter(row=>row&&typeof row.title==='string'&&typeof row.action==='string').map(row=>({title:clean(row.title),tools:clean(row.tools),action:clean(removePrecision(row.action))})).filter(row=>row.title&&row.action):[];
 if(type!=='hair')return {...raw,summary:clean(clean(raw.summary),HAIR),steps:steps.filter(row=>!HAIR.test([row.title,row.tools,row.action].join(' ')))};
 const hair=steps.filter(row=>!MAKEUP.test([row.title,row.tools,row.action].join(' ')));
 if(!hair.length)throw new Error('发型教程没有有效的发型步骤');
 for(const row of hair){
  if(/修剪至|修剪发尾|剪到|剪至/.test(row.action)&&!/专业|技师|发型师|沙龙/.test(row.action))row.action='仅在现有长度足够时进行专业修剪；'+row.action;
  if(/直板夹|平板夹|夹板|夹直|卷发棒/.test(row.tools+' '+row.action)&&!(/完全干燥|吹干|干发/.test(row.action)&&/隔热/.test(row.action)))row.action='使用热工具前，须待头发完全干燥并使用隔热产品。'+row.action;
 }
 const feasibility={title:'先确认长度与操作条件',tools:'镜子、目标发型图',action:'短发不能靠热工具变长；若目标长于现有长度，需留长、假发或专业接发；剪烫染请先咨询发型师。'};
 return {...raw,summary:clean(clean(raw.summary),MAKEUP)||'发型打理建议，先确认现有长度和目标所需条件。',steps:[feasibility,...hair]};
}
module.exports = {normalizeDiagnosis, normalizeReview, normalizeTutorial};
