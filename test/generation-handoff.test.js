const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('confirmation starts generation before navigation and detail reuses that same request',async()=>{
 let owner='alice',resolve,calls=0;
 const ctx={module:{exports:{}},setTimeout,clearTimeout,
  require:key=>key==='./auth'?{currentUser:()=>({openid:owner}),isLoggedIn:()=>true}:{},
  wx:{cloud:{callFunction:({data})=>{assert.equal(data.action,'runTask');calls++;return new Promise(done=>resolve=done);}}}};
 vm.runInNewContext(fs.readFileSync('miniprogram/services/beauty.js','utf8'),ctx);
 const b=ctx.module.exports,task={id:'t',status:'queued',revision:0,type:'makeup'};
 const pending=b.beginTask(task);assert.equal(calls,1);
 assert.equal(b.initialTask('t').id,'t');assert.equal(b.runTask('t'),pending);assert.equal(calls,1);
 const image={...task,status:'image_ready',result:{imageFileID:'cloud://test/result.png'}};
 resolve({result:{ok:true,data:image}});assert.equal((await pending).status,'image_ready');
 assert.equal(b.initialTask('t'),undefined,'a revisited page must read current state rather than show a cached result');
 owner='bob';assert.equal(b.initialTask('t'),undefined);
});
test('a network failure before server claim does not pin a queued task to a rejected handoff',async()=>{
 let reject,calls=0;
 const ctx={module:{exports:{}},setTimeout,clearTimeout,require:key=>key==='./auth'?{currentUser:()=>({openid:'alice'})}:{},
  wx:{cloud:{callFunction:()=>{calls++;if(calls===1)return new Promise((_,fail)=>reject=fail);return Promise.resolve({result:{ok:true,data:{id:'t',status:'processing'}}});}}}};
 vm.runInNewContext(fs.readFileSync('miniprogram/services/beauty.js','utf8'),ctx);
 const b=ctx.module.exports,first=b.beginTask({id:'t',status:'queued'});
 reject(new Error('network before claim'));await assert.rejects(first,/network/);
 assert.equal(b.initialTask('t'),undefined);
 assert.equal((await b.runTask('t')).status,'processing');assert.equal(calls,2);
});
