const {imageData}=require('./image-input');
const {validatePNG}=require('./png-image');
const MODEL='doubao-seedream-5-0-flash-260915';
const ENDPOINT='https://ark.cn-beijing.volces.com/api/v3/images/generations';
const SEEDREAM_CONFIG={imageProvider:'volcengine',imageModel:MODEL};
async function prepare(cloud,task){
 const files=await Promise.all([cloud.downloadFile({fileID:task.template.referenceFileID}),cloud.downloadFile({fileID:task.fileID})]);
 const renderer=require('./diagnosis-report'),{bounds}=require('./report-geometry');
 const photo=await renderer.decodePhoto(files[0].fileContent),geometry=await renderer.detect(photo);
 const b=bounds(geometry.regions.oval),w=b[2]-b[0],h=b[3]-b[1];
 const coords=[b[0]-.05*w,b[1]-.05*h,b[2]+.05*w,b[3]+.05*h];
 const bbox=coords.map((n,i)=>Math.max(0,Math.min(999,Math.round(999*n/(i%2?photo.height:photo.width)))));
 return {template:files[0].fileContent,subject:files[1].fileContent,bbox};
}
async function prepareMasked(cloud,task){
 const renderer=require('./diagnosis-report');
 const {bounds,fitCrop}=require('./report-geometry'),{createCanvas}=require('@napi-rs/canvas');
 const files=await Promise.all([cloud.downloadFile({fileID:task.template.referenceFileID}),cloud.downloadFile({fileID:task.fileID})]);
 const template=await renderer.decodePhoto(files[0].fileContent),subject=await renderer.decodePhoto(files[1].fileContent);
 const [tg,sg]=await Promise.all([renderer.detect(template),renderer.detect(subject)]);
 const canvas=createCanvas(template.width,template.height),c=canvas.getContext('2d');c.drawImage(template.image,0,0);
 const b=bounds(tg.regions.oval),fw=b[2]-b[0],fh=b[3]-b[1];
 const sample=c.getImageData(Math.round(b[0]+fw*.2),Math.round(b[1]+fh*.5),Math.max(1,Math.round(fw*.12)),Math.max(1,Math.round(fh*.1))).data;
 const rgb=[0,1,2].map(k=>{const values=[];for(let i=k;i<sample.length;i+=4)values.push(sample[i]);values.sort((a,b)=>a-b);return values[Math.floor(values.length/2)];});
 c.fillStyle='rgb('+rgb.join(',')+')';c.beginPath();c.ellipse((b[0]+b[2])/2,(b[1]+b[3])/2,fw*.51,fh*.51,0,0,Math.PI*2);c.fill();
 const sb=bounds(sg.regions.oval),sw=sb[2]-sb[0],sh=sb[3]-sb[1];
 const crop=fitCrop(subject.width,subject.height,[sb[0]-.12*sw,sb[1]-.12*sh,sb[2]+.12*sw,sb[3]+.08*sh],1);
 const face=createCanvas(768,768);face.getContext('2d').drawImage(subject.image,crop[0],crop[1],crop[2]-crop[0],crop[3]-crop[1],0,0,768,768);
 const expanded=[b[0]-.05*fw,b[1]-.05*fh,b[2]+.05*fw,b[3]+.05*fh];
 const bbox=expanded.map((n,i)=>Math.max(0,Math.min(999,Math.round(999*n/(i%2?template.height:template.width)))));
 return {template:canvas.toBuffer('image/png'),subject:face.toBuffer('image/png'),bbox};
}
async function prepareStyle(cloud,task){
 const [subject,template]=await Promise.all([
  cloud.downloadFile({fileID:task.fileID}),
  cloud.downloadFile({fileID:task.template.referenceFileID}),
 ]);
 return {subject:subject.fileContent,template:template.fileContent};
}
function createSeedreamGenerator(cloud,env,transport,preprocessing={prepare:task=>task.type==='portrait'?prepareMasked(cloud,task):prepareStyle(cloud,task)}){
 const key=String(env.ARK_API_KEY||'').trim();
 return {
  ready:task=>Boolean(key&&!/^(your_|replace_|填写|你的)/i.test(key)&&['hair','makeup','portrait'].includes(task?.type)&&/^cloud:\/\/[^/\s]+\/[^?\s]+$/.test(task?.template?.referenceFileID||'')),
  async validateReference(task){try{imageData((await cloud.downloadFile({fileID:task.template.referenceFileID})).fileContent);}catch(_){throw new Error('模板参考图不可用，请稍后再试');}},
  async generate(task,budget){
   if(!this.ready(task))throw new Error('火山引擎生图服务或参考图尚未配置');
   // New tasks snapshot SEEDREAM_CONFIG. Never execute retired snapshots under false metadata.
   const snapshot=task.template;
   if(snapshot.imageProvider&&snapshot.imageProvider!==SEEDREAM_CONFIG.imageProvider||snapshot.imageModel&&snapshot.imageModel!==MODEL)
    throw new Error('任务模型配置已更新，请重新生成');
   const portrait=task.type==='portrait';
   if(!portrait&&(typeof snapshot.prompt!=='string'||!snapshot.prompt.trim()))throw new Error('模板风格提示词缺失');
   const input=await budget.run(()=>preprocessing.prepare(task));
   if(portrait&&(!Array.isArray(input.bbox)||input.bbox.length!==4||input.bbox.some(n=>!Number.isInteger(n)||n<0||n>999)||input.bbox[0]>=input.bbox[2]||input.bbox[1]>=input.bbox[3]))throw new Error('模板面部定位失败');
   const prompt=portrait
    ? '编辑图1：将图1中<bbox>'+input.bbox.join(' ')+'</bbox>范围内的人脸完全替换成图2本人的脸。图2是唯一面部身份来源，准确保留其脸型、眉眼、鼻子和嘴唇特征；不要保留图1模特的面孔。沿用图1人物的头部角度、视线、表情及光照。保持图1的发型、发饰、服装、身体姿态、手部、背景、镜头和构图不变；图2只提供面部，不带入其衣着和背景。只输出一张3:4写真效果图，无文字、无拼图。'
    : '编辑图1：图1是本人唯一身份与五官来源；图2仅供模板风格参考，不复制模板模特的面孔。'+
      (task.type==='hair'?'仅改变头发及必要发饰，保留本人五官、脸型、肤色、妆容、表情、衣着和背景。':'仅改变妆容，保留本人五官结构、脸型、发型、肤色、衣着和背景。')+
      '\n'+snapshot.prompt+'\n只输出一张3:4真实效果图，无文字、无拼图。';
   const body={model:MODEL,prompt,image:(portrait?[input.template,input.subject]:[input.subject,input.template]).map(imageData),size:'864x1152',response_format:'b64_json',output_format:'png',watermark:false};
   const response=await budget.run(()=>transport(ENDPOINT,body,key,Math.min(35000,budget.remaining())));
   const item=response?.data?.[0];
   if(response?.error||response?.model&&response.model!==MODEL||response?.data?.length!==1||item?.error||typeof item?.b64_json!=='string'||!item.b64_json||item.b64_json.length>28*1024*1024||item.media_type&&!['image/png','image/jpeg','image/webp'].includes(item.media_type))throw new Error('生图模型没有返回有效图片');
   const bytes=Buffer.from(item.b64_json,'base64');
   const isPNG=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
   if(isPNG)validatePNG(bytes);
   // Validate actual pixels even when the endpoint claims PNG; normalize JPEG locally.
   const photo=await budget.run(()=>require('./diagnosis-report').decodePhoto(bytes));
   if(photo.width<768||photo.height<1024||Math.abs(photo.width/photo.height-3/4)>.005)throw new Error('生成图片尺寸或比例不符合要求');
   if(isPNG)return bytes;
   const {createCanvas}=require('@napi-rs/canvas'),canvas=createCanvas(photo.width,photo.height);
   canvas.getContext('2d').drawImage(photo.image,0,0);
   return validatePNG(canvas.toBuffer('image/png'));
  },
 };
}
module.exports={createSeedreamGenerator,SEEDREAM_CONFIG,prepare,prepareMasked};
