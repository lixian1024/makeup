const fs=require('fs'),path=require('path');
const {bounds,deriveGuides,joinContour}=require('./report-geometry');
const ASSETS=path.join(__dirname,'report-assets');
let detectorPromise,inference=Promise.resolve();
function dimensions(bytes){
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
 if(bytes[0]===255&&bytes[1]===216){
  let i=2;
  while(i+8<bytes.length){if(bytes[i]!==255)break;const marker=bytes[i+1];i+=2;if(marker===0xd8||marker===1)continue;
   const len=bytes.readUInt16BE(i);if(len<2||i+len>bytes.length)break;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))return [bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+3)];i+=len;
  }
 }
 if(bytes.length>=30&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'){
  const type=bytes.toString('ascii',12,16);
  if(type==='VP8X')return [bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1];
  if(type==='VP8L'){const bits=bytes.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  if(type==='VP8 '&&bytes.subarray(23,26).equals(Buffer.from([0x9d,1,0x2a])))return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
 }
 throw new Error('图片格式无效，请使用JPEG、PNG或WebP照片');
}
async function decodePhoto(bytes){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>10*1024*1024)throw new Error('请使用10MB以内的照片');
 const [w,h]=dimensions(bytes);if(Math.min(w,h)<160||Math.max(w,h)>10000||w*h>24000000)throw new Error('照片尺寸不合适，请使用清晰且不超过2400万像素的照片');
 try {const {loadImage}=require('@napi-rs/canvas');const image=await loadImage(bytes);return {image,width:image.width,height:image.height};}
 catch(_){throw new Error('图片无法读取，请重新上传照片');}
}
function graph(name){
 return {load:async()=>{
  const folder=path.join(ASSETS,'models',name),value=JSON.parse(fs.readFileSync(path.join(folder,'model.json'),'utf8'));
  const chunks=[],weightSpecs=[];
  for(const group of value.weightsManifest){weightSpecs.push(...group.weights);for(const name of group.paths){if(path.basename(name)!==name)throw new Error('模型配置无效');chunks.push(fs.readFileSync(path.join(folder,name)));}}
  const bytes=Buffer.concat(chunks);
  return {modelTopology:value.modelTopology,signature:value.signature,format:value.format,generatedBy:value.generatedBy,convertedBy:value.convertedBy,weightSpecs,weightData:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
 }};
}
async function detector(){
 if(!detectorPromise)detectorPromise=(async()=>{
  const tf=require('@tensorflow/tfjs'),{load}=require('@tensorflow-models/face-landmarks-detection/dist/tfjs/detector');
  await tf.setBackend('cpu');await tf.ready();
  return load({runtime:'tfjs',maxFaces:2,refineLandmarks:false,detectorModelUrl:graph('detector'),landmarkModelUrl:graph('landmark')});
 })().catch(err=>{detectorPromise=null;throw err;});
 return detectorPromise;
}
async function detect(photo){
 const run=async()=>{
  const tf=require('@tensorflow/tfjs'),{createCanvas}=require('@napi-rs/canvas');
  const model=await detector(),scale=Math.min(1,768/Math.max(photo.width,photo.height));
  const w=Math.round(photo.width*scale),h=Math.round(photo.height*scale),c=createCanvas(w,h),ctx=c.getContext('2d');
  ctx.drawImage(photo.image,0,0,w,h);const rgba=ctx.getImageData(0,0,w,h).data;
  const input=tf.tidy(()=>tf.tensor3d(rgba,[h,w,4],'int32').slice([0,0,0],[h,w,3]));
  let faces;try{model.reset();faces=await model.estimateFaces(input,{flipHorizontal:false,staticImageMode:true});}finally{input.dispose();}
  if(faces.length!==1)throw new Error(faces.length?'检测到多人脸，请使用单人照片':'未检测到清晰正脸，请更换照片');
  const points=faces[0].keypoints.map(p=>[p.x*photo.width/w,p.y*photo.height/h]);
  if(points.length<468||points.some(p=>!p.every(Number.isFinite)))throw new Error('面部定位失败，请重新上传');
  const indices=require('@tensorflow-models/face-landmarks-detection/dist/constants').MEDIAPIPE_FACE_MESH_KEYPOINTS_BY_CONTOUR,take=ids=>ids.map(i=>points[i]);
  const regions={oval:take(indices.faceOval.slice(0,-1)),eyeLeft:take(joinContour(indices.leftEye)),eyeRight:take(joinContour(indices.rightEye)),browLeft:take(indices.leftEyebrow),browRight:take(indices.rightEyebrow),nose:take([168,6,197,195,5,4,1,19,94,2,98,327]),lips:take([61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185])};
  const box=bounds(regions.oval);
  if(box[2]-box[0]<photo.width*.12||box[3]-box[1]<photo.height*.12||regions.oval.some(p=>p[0]<0||p[0]>photo.width||p[1]<0||p[1]>photo.height))throw new Error('面部过小或被截断，请换清晰完整的正脸照片');
  deriveGuides(regions);
  return {width:photo.width,height:photo.height,engine:'mediapipe-facemesh-tfjs-1.0.6',landmarkCount:points.length,regions};
 };
 const next=inference.then(run);inference=next.catch(()=>{});return next;
}
async function faceEvidence(photo,geometry){
 const {fitCrop}=require('./report-geometry'),{createCanvas}=require('@napi-rs/canvas');
 if(!geometry?.regions?.oval||geometry.width!==photo.width||geometry.height!==photo.height)throw new Error('面部证据定位与原照不一致');
 const b=bounds(geometry.regions.oval),w=b[2]-b[0],h=b[3]-b[1];
 const crop=fitCrop(photo.width,photo.height,[b[0]-.15*w,b[1]-.12*h,b[2]+.15*w,b[3]+.18*h],1);
 const canvas=createCanvas(768,768);canvas.getContext('2d').drawImage(photo.image,crop[0],crop[1],crop[2]-crop[0],crop[3]-crop[1],0,0,768,768);
 return 'data:image/png;base64,'+canvas.toBuffer('image/png').toString('base64');
}
async function renderReports(photo,analysis,geometry){return require('./report-canvas').renderReports(photo,analysis,geometry);}
async function renderReviewReport(photo,analysis,geometry){return require('./report-canvas').renderReviewReport(photo,analysis,geometry);}
async function runtimeCheck(){
 const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
 if(!GlobalFonts.registerFromPath(path.join(ASSETS,'NotoSansCJKsc-Regular.otf'),'BeautyReportRuntimeCheck'))throw new Error('报告字体无法加载');
 const canvas=createCanvas(64,64),ctx=canvas.getContext('2d');ctx.font='24px BeautyReportRuntimeCheck';ctx.fillText('分析',0,25);
 if(!canvas.toBuffer('image/png').length)throw new Error('报告排版引擎不可用');
 await detector();
 return {available:true,reportVersion:'layered-v2'};
}
module.exports={decodePhoto,detect,faceEvidence,renderReports,renderReviewReport,runtimeCheck};
