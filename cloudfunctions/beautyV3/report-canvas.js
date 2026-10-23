const {bounds}=require('./report-geometry');
const {Page,around,item}=require('./report-page');
const {renderColorReport,renderReviewReport}=require('./report-panels');
async function renderReports(photo,analysis,g){
 if(!g||g.width!==photo.width||g.height!==photo.height)throw new Error('定位结果与照片不一致');
 const r=g.regions,face=bounds(r.oval),fw=face[2]-face[0],fh=face[3]-face[1];
 const head=around(face,1.9,2.38,fh*.15),brow=bounds([...r.browLeft,...r.browRight,...r.eyeLeft,...r.eyeRight]);
 const sections=[
  ['轮廓与整体',item(analysis.features,/脸|轮廓/)],['眉眼观察',item(analysis.features,/眉|眼/)],['鼻部线条',item(analysis.features,/鼻/)],['唇部观察',item(analysis.features,/唇/)],['发型与建议',analysis.hair.summary],
 ];
 const overall=new Page(photo,g);overall.text(68,68,'个人风格观察',26,'#8d4a61',true);overall.text(65,113,'面部分析报告',72,overall.accent,true);
 overall.block([69,214,1260,106],analysis.overall.summary,34);
 overall.card([48,347,1312,1118],'#f5e8ed',30,null);
 const main=overall.photo(head,[64,363,760,1080]);overall.poly(r.oval,main,undefined,2,true,true);overall.guides(main);
 sections.forEach(([title,body],i)=>{const y=363+i*217;overall.card([850,y,494,203]);overall.text(875,y+16,`0${i+1}`,24,'#8d4a61',true);overall.text(930,y+12,title,32,overall.accent,true);overall.block([875,y+72,441,118],body,29);});
 overall.text(69,1500,'妆发细节建议',42,overall.accent,true);
 for(let i=0;i<2;i++){const x=64+i*648;overall.card([x,1572,632,352]);overall.text(x+23,1587,i?'发根与分缝':'眉眼细节',31,overall.accent,true);
  overall.photo(i?around([face[0],face[1]-fh*.55,face[2],face[1]-fh*.15],1.1,1):around(brow,1.15,1.2),[x+28,1644,560,125]);
  overall.block([x+24,1791,583,119],i?item(analysis.hair,/发顶|分缝|刘海/):item(analysis.features,/眉|眼/),28);}
 overall.footer();
 if(analysis.overall.items?.length)overall.addSupplement('本次总体建议',analysis.overall.items.map(row=>`${row.title}：${row.detail}`).join('\n'));

 const features=new Page(photo,g,'#593f49');features.text(68,74,'五官分析报告',72,features.accent,true);features.text(70,198,'同一原照观察 · 关键点辅助定位',28,'#75666d');
 features.photo(around(face,1.95,1.75),[64,300,706,706]);
 features.card([794,300,550,275]);features.text(818,317,'01 轮廓与整体观察',33,features.accent,true);features.block([818,391,498,165],sections[0][1],29);
 features.card([794,599,550,407]);features.text(818,616,'02 眉眼特征',34,features.accent,true);
 const ep=features.photo(around(brow,1.2,1.5),[814,687,505,145]);for(const name of ['eyeLeft','eyeRight'])features.poly(r[name],ep,'#ffdb91',1.7);
 features.block([818,858,499,130],sections[1][1],28);features.block([68,1025,1270,72],'主图直接裁切原照；局部线条仅辅助定位，不作比例或毫米测量。',24,'#75666d');
 const lower=[['鼻部特征',r.nose,item(analysis.features,/鼻/),around(bounds(r.nose),2.3,1.4)],['唇部特征',r.lips,item(analysis.features,/唇/),around(bounds(r.lips),1.8,2.8)],['下颌与下巴',r.oval.filter(p=>p[1]>face[1]+fh*.65),item(analysis.features,/下颌|下巴/),[face[0],face[1]+fh*.56,face[2],face[3]+fh*.12]],['妆容细节建议',[],analysis.color.makeup?.length?analysis.color.makeup.map(row=>`${row.title}：${row.detail}`).join('\n'):'本次未获得明确妆容建议，请结合眉眼与唇部观察小幅尝试。',around(face,1.1,1.1)]];
 lower.forEach(([title,points,body,crop],i)=>{const x=64+(i%2)*654,y=1120+Math.floor(i/2)*404;features.card([x,y,626,382]);features.text(x+23,y+17,`0${i+3} ${title}`,33,features.accent,true);
  const p=features.photo(crop,[x+24,y+97,240,200]);if(points.length)features.poly(i===0?points.slice(0,10):points,p,i===2?'#fff':'#ffdb91',1.7,i===2,i===1);features.block([x+282,y+94,320,267],body,27);});features.footer();

 const hair=new Page(photo,g,'#593f49');hair.text(67,73,'发型分析报告',72,hair.accent,true);hair.block([70,180,1260,90],analysis.hair.summary,32);
 hair.photo(around(face,2.12,2.05,-fh*.15),[64,284,704,768]);
 const rois=[['额前区域',around([face[0]+fw*.15,face[1]-fh*.4,face[2]-fw*.15,face[1]+fh*.1],1,1),item(analysis.hair,/刘海|额前|分缝/)],['头顶区域',around([face[0],face[1]-fh*.7,face[2],face[1]],1.25,1.1),item(analysis.hair,/发顶|顶部/)],['脸旁区域',around([face[2]-fw*.15,face[1]+fh*.1,face[2]+fw*.4,face[3]-fh*.1],1,1),item(analysis.hair,/两侧|脸旁/)],['颈肩区域',around([face[0]-fw*.1,face[3]-fh*.15,face[2]+fw*.1,face[3]+fh*.4],1,1),item(analysis.hair,/发尾|颈肩/ )]];
 rois.forEach(([title,crop,body],i)=>{const y=284+i*196;hair.card([790,y,554,180]);hair.photo(crop,[810,y+24,132,132],true);hair.text(965,y+17,title,31,hair.accent,true);hair.block([965,y+74,356,90],body,26);});
 hair.text(68,1100,'本次发型观察',37,hair.accent,true);const items=analysis.hair.items?.length?analysis.hair.items:[{title:'当前观察',detail:analysis.hair.summary}];
 items.slice(0,4).forEach((row,i)=>{const x=64+(i%2)*654,y=1171+Math.floor(i/2)*254;hair.card([x,y,626,232],'#f5e8ed');hair.text(x+25,y+17,row.title,31,hair.accent,true);hair.block([x+25,y+76,576,137],row.detail,28);});
 hair.card([64,1710,1280,206],'#f5e8ed');hair.text(89,1727,'打理方向与观察范围',33,hair.accent,true);hair.block([89,1791,1230,109],'建议以报告中的本次照片观察为依据，先小幅调整，再确认是否适合自己。\n局部图用于观察位置；不代表发际线定位、自动头发分割或新发型效果图。',27);
 hair.footer('仅依据照片可见的正面发型观察；后脑、真实发量密度与发质需补充照片。\n人像及局部均直接裁切原照，没有重绘人物。');
 return [{key:'overall',title:'面部分析报告',bytes:overall.bytes()},{key:'features',title:'五官分析报告',bytes:features.bytes()},{key:'hair',title:'发型分析报告',bytes:hair.bytes()},renderColorReport(photo,analysis.color,g)];
}
module.exports={renderReports,renderReviewReport};
