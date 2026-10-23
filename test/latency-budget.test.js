const test=require('node:test');
const assert=require('node:assert/strict');
const {createBudget}=require('../cloudfunctions/beautyV3/latency-budget');
test('the generation budget bounds stalled storage and never starts subsequent work',async()=>{
 const budget=createBudget(20);let started=false;
 await assert.rejects(budget.run(()=>new Promise(()=>{})),/等待时限/);
 await assert.rejects(budget.run(()=>{started=true;}),/等待时限/);
 assert.equal(started,false);
});
test('an upload arriving after the generation deadline is cleaned up',async()=>{
 const budget=createBudget(20);let complete;const removed=[];
 const upload=budget.run(()=>new Promise(resolve=>complete=resolve),late=>removed.push(late.fileID));
 await assert.rejects(upload,/等待时限/);
 complete({fileID:'cloud://synthetic/late-result'});
 await new Promise(setImmediate);
 assert.deepEqual(removed,['cloud://synthetic/late-result']);
});
test('synchronous work completed after the deadline is rejected and cleaned',async()=>{
 const budget=createBudget(5),removed=[];
 await assert.rejects(budget.run(()=>{const end=Date.now()+25;while(Date.now()<end){}return 'late';},value=>removed.push(value)),/等待时限/);
 await new Promise(setImmediate);assert.deepEqual(removed,['late']);
});
