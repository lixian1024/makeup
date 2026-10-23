const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('hung read-only task query times out locally but does not retry generation',async()=>{
  let expire, calls=0;
  const ctx={module:{exports:{}},require:()=>({}),wx:{cloud:{callFunction:()=>{calls++;return new Promise(()=>{});}}},
    setTimeout:(fn,ms)=>{assert.ok(ms>=10000&&ms<=30000);expire=fn;return 1;},clearTimeout:()=>{}};
  vm.runInNewContext(fs.readFileSync('miniprogram/services/beauty.js','utf8'),ctx);
  const pending=ctx.module.exports.call('getTask',{id:'synthetic-task'});
  assert.equal(typeof expire,'function'); expire();
  await assert.rejects(pending,/超时/); assert.equal(calls,1);
});
