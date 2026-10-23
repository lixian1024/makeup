const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const {renderReports}=require('../cloudfunctions/beautyV3/report-canvas');
const {Page}=require('../cloudfunctions/beautyV3/report-page');
const geometry={width:800,height:1000,regions:{oval:[[250,300],[550,300],[570,500],[550,700],[250,700],[230,500]],eyeLeft:[[300,450],[350,450],[350,470],[300,470]],eyeRight:[[450,450],[500,450],[500,470],[450,470]],browLeft:[[290,410],[360,410]],browRight:[[440,410],[510,410]],nose:[[400,470],[400,560]],lips:[[365,610],[435,610]]}};
test('feature and hair main photos contain only the source pixels; overall and feature close-ups retain their hints',async()=>{
 const c=createCanvas(800,1000),ctx=c.getContext('2d');ctx.fillStyle='#e4b5a2';ctx.fillRect(0,0,800,1000);
 const photo={image:c,width:800,height:1000},part={summary:'可见观察',items:[{title:'眉眼',detail:'自然眉形'}]},analysis={overall:part,features:part,hair:part,color:{summary:'需要自然光复核',recommended:[{name:'灰蓝',hex:'#8899aa'}]}};
 const reports=await renderReports(photo,analysis,geometry);
 for(const [key,box] of [['features',[84,320,666,666]],['hair',[84,304,664,728]]]){
  const im=await loadImage(reports.find(r=>r.key===key).bytes),out=createCanvas(im.width,im.height),x=out.getContext('2d');x.drawImage(im,0,0);const pixels=x.getImageData(...box).data;
  let altered=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]!==228||pixels[i+1]!==181||pixels[i+2]!==162)altered++;
  assert.equal(altered,0,key+' main photograph must be free of outlines, dots and guides');
 }
 const panel=new Page(photo,geometry),mapping=panel.photo([230,300,570,700],[64,64,700,700]);panel.guides(mapping);assert.ok(panel.bytes().length>10000);
});
test('both overall recommendations survive into the shareable report image',async()=>{
 const photo={image:createCanvas(800,1000),width:800,height:1000},part={summary:'自然轮廓',items:[{title:'眉眼',detail:'可见线条'}]};
 const recommendations=['第一项独特建议保持眉部自然走向。','第二项独特建议先检查发丝长度。'];
 const analysis={overall:{...part,items:recommendations.map((detail,i)=>({title:'建议'+i,detail}))},features:part,hair:part,color:{summary:'需复核',recommended:[{name:'灰蓝',hex:'#8899aa'}]}};
 const original=Page.prototype.text,drawn=[];Page.prototype.text=function(x,y,value,...args){drawn.push(String(value));return original.call(this,x,y,value,...args);};
 try{await renderReports(photo,analysis,geometry);}finally{Page.prototype.text=original;}
 for(const advice of recommendations)assert.ok(drawn.join('').includes(advice),'shareable reports must retain '+advice);
});
