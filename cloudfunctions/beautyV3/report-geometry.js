const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function fitCrop(width,height,box,aspect) {
 if (![width,height,...box,aspect].every(Number.isFinite)||Math.min(width,height,aspect)<=0||box[2]<=box[0]||box[3]<=box[1]) throw new Error('照片裁切区域无效');
 let w=Math.max(box[2]-box[0],(box[3]-box[1])*aspect),h=w/aspect;
 const scale=Math.min(1,width/w,height/h);w*=scale;h*=scale;
 const x=clamp((box[0]+box[2]-w)/2,0,width-w),y=clamp((box[1]+box[3]-h)/2,0,height-h);
 return [x,y,x+w,y+h];
}
function mapPoints(points,crop,target){
 const sx=target[2]/(crop[2]-crop[0]),sy=target[3]/(crop[3]-crop[1]);
 if (!Number.isFinite(sx)||sx<=0||Math.abs(sx-sy)>1e-6)throw new Error('照片必须等比缩放');
 return points.map(p=>{if(!p.slice(0,2).every(Number.isFinite))throw new Error('定位点无效');return [target[0]+(p[0]-crop[0])*sx,target[1]+(p[1]-crop[1])*sy];});
}
const center=pts=>[0,1].map(k=>pts.reduce((n,p)=>n+p[k],0)/pts.length);
const bounds=pts=>[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];
function deriveGuides(regions){
 for(const name of ['oval','eyeLeft','eyeRight','browLeft','browRight','nose'])if(!Array.isArray(regions[name])||regions[name].length<2||!regions[name].every(p=>p.length>=2&&p.every(Number.isFinite)))throw new Error('定位结果不完整');
 const eyes=[regions.eyeLeft,regions.eyeRight].sort((a,b)=>center(a)[0]-center(b)[0]),[a,b]=eyes.map(center);
 if(Math.hypot(b[0]-a[0],b[1]-a[1])<1)throw new Error('眼部定位不可靠');
 const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(angle),s=Math.sin(angle);
 const align=p=>[p[0]*c+p[1]*s,-p[0]*s+p[1]*c],unalign=p=>[p[0]*c-p[1]*s,p[0]*s+p[1]*c];
 const eyeV=(align(a)[1]+align(b)[1])/2,oval=regions.oval.map(align),intersections=[];
 for(let i=0;i<oval.length;i++){
  const p=oval[i],q=oval[(i+1)%oval.length];
  if((p[1]<=eyeV&&eyeV<q[1])||(q[1]<=eyeV&&eyeV<p[1]))intersections.push(p[0]+(eyeV-p[1])*(q[0]-p[0])/(q[1]-p[1]));
 }
 if(intersections.length!==2)throw new Error('轮廓定位不可靠');
 const [left,right]=intersections.sort((a,b)=>a-b);
 const eyeBounds=eyes.map(p=>bounds(p.map(align))),fiveEyeBoundaries=[left,eyeBounds[0][0],eyeBounds[0][2],eyeBounds[1][0],eyeBounds[1][2],right];
 if(fiveEyeBoundaries.some((v,i)=>i&&v<=fiveEyeBoundaries[i-1]))throw new Error('眼部定位不可靠');
 const brows=[regions.browLeft,regions.browRight].map(p=>p.map(align)).sort((a,b)=>center(a)[0]-center(b)[0]);
 const innerA=brows[0].reduce((a,b)=>a[0]>b[0]?a:b),innerB=brows[1].reduce((a,b)=>a[0]<b[0]?a:b);
 const levels=[Math.min(...oval.map(p=>p[1])),(innerA[1]+innerB[1])/2,Math.max(...regions.nose.map(p=>align(p)[1])),Math.max(...oval.map(p=>p[1]))];
 if(levels.some((v,i)=>i&&v<=levels[i-1])||Math.abs(angle)>Math.PI/9)throw new Error('请保持正脸平视，头部倾斜较大');
 return {fiveEyeBoundaries,levels,eyeV,angle,unalign,hairlineDetected:false,upperThirdMeasured:false};
}
function joinContour(ids){
 const split=ids.indexOf(ids[0],1);
 return split<0?ids.slice():[...ids.slice(0,split),...ids.slice(split+1).reverse()];
}
module.exports={fitCrop,mapPoints,deriveGuides,bounds,joinContour};
