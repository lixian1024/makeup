const test=require('node:test');
const assert=require('node:assert/strict');
const {imageCountLabel,selectRecords}=require('../prototype_v4/template-library-model');
test('standard image progress excludes attached personal trials and carries the definition id',()=>{
 assert.equal(imageCountLabel({planId:'P001',production:{generated:2,expected:4},assets:[{},{},{},{}]}),'P001 · 标准图 2/4');
 assert.equal(imageCountLabel({assets:[{},{}]}),'2 张图片');
});
test('definition ids can find existing legacy samples independently of their internal record id',()=>{
 const r={id:'gpt-old-hair',planId:'H001',name:'发型',category:'锁骨发',description:'',tags:[],type:'hair',kind:'candidate',source:{group:'batch',label:'新批次'}};
 assert.deepEqual(selectRecords([r],{q:'h001'}),[r]);
 assert.deepEqual(selectRecords([r],{q:'H001',type:'makeup'}),[]);
});

test('published records leave the pending review filter while retaining historical production evidence',()=>{
 const r={id:'a',kind:'candidate',name:'发型',tags:[],source:{group:'batch',label:'批次'},publication:{status:'published',cost:20}};
 assert.deepEqual(selectRecords([r],{kind:'published'}),[r]);
 assert.deepEqual(selectRecords([r],{kind:'candidate'}),[]);
 assert.equal(r.kind,'candidate');
});
