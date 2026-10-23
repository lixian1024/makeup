const test=require('node:test'),assert=require('node:assert/strict');
const {fitCrop,mapPoints,deriveGuides}=require('../cloudfunctions/beautyV3/report-geometry');
test('dynamic crop preserves aspect, stays in the photo and shifts edge subjects without stretching',()=>{
 assert.deepEqual(fitCrop(1000,800,[100,200,500,600],1),[100,200,500,600]);
 assert.deepEqual(fitCrop(1000,800,[-100,100,500,500],1.5),[0,100,600,500]);
 const box=fitCrop(800,1000,[200,700,700,1200],1);
 assert.deepEqual(box,[200,500,700,1000]);
 assert.throws(()=>fitCrop(1000,800,[1,2,1,5],1));
 assert.throws(()=>fitCrop(1000,800,[0,0,NaN,5],1));
});
test('overlay points use crop origin and equal scale on both axes',()=>{
 assert.deepEqual(mapPoints([[170,385],[854,1357],[512,871]],[170,385,854,1357],[64,363,760,1080]),[[64,363],[824,1443],[444,903]]);
 assert.throws(()=>mapPoints([[5,5]],[0,0,100,100],[0,0,200,300]));
});
test('five eyes follows actual eye corners and face edge, and forehead never becomes measured hairline',()=>{
 const regions={oval:[[200,100],[800,100],[800,800],[200,800]],eyeLeft:[[300,350],[400,350],[400,370],[300,370]],eyeRight:[[600,350],[700,350],[700,370],[600,370]],browLeft:[[280,300],[430,300]],browRight:[[570,300],[720,300]],nose:[[500,400],[500,550]],lips:[[450,650],[550,650]]};
 const g=deriveGuides(regions);
 assert.deepEqual(g.fiveEyeBoundaries,[200,300,400,600,700,800]);
 assert.deepEqual(g.levels,[100,300,550,800]);
 assert.equal(g.hairlineDetected,false);assert.equal(g.upperThirdMeasured,false);
 assert.throws(()=>deriveGuides({...regions,eyeRight:regions.eyeLeft}));
});
test('eye arcs are joined at their shared corner without a diagonal connector',()=>{
 const {joinContour}=require('../cloudfunctions/beautyV3/report-geometry');
 assert.deepEqual(joinContour([1,2,3,1,6,5,4]),[1,2,3,4,5,6]);
});
