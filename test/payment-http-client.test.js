const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
function client(result){let request;const context={module:{exports:{}},require:()=>({cloudEnvId:'env',paymentIntegration:{enabled:true,functionName:'xmzz-jolg0y85-demo-scfweb'}}),wx:{cloud:{callHTTPFunction:options=>{request=options;queueMicrotask(()=>options.success(result));}}}};
 vm.runInNewContext(fs.readFileSync('miniprogram/services/points-pay.js','utf8'),context);return {client:context.module.exports,request:()=>request};}
test('points requests use the actual HTTP function and preserve the server response envelope',async()=>{
 const f=client({statusCode:200,data:{ok:true,data:{orderNo:'o',points:100,amountFen:1000}}});
 const order=await f.client.call('purchase',{packId:'p100',requestId:'r'});
 assert.equal(order.amountFen,1000);assert.equal(f.request().name,'xmzz-jolg0y85-demo-scfweb');assert.equal(f.request().path,'/v3-points/purchase');
 assert.equal(f.request().data.payer,undefined);
});
test('stock integration responses and HTTP errors never count as points delivery',async()=>{
 for(const response of [{statusCode:200,data:{code:0,data:{trade_state:'SUCCESS'}}},{statusCode:404,data:'not found'},{statusCode:200,data:{ok:false,error:'service error'}}])
  await assert.rejects(client(response).client.call('getOrder',{orderNo:'o'}));
});

test('recharge configuration goes directly to HTTP settings without an extra beautyV3 request',async()=>{
 const f=client({statusCode:200,data:{ok:true,data:{paymentEnabled:true,packs:[{id:'p100',points:100,amountFen:1000}]}}});
 let cloudCalls=0;const module={exports:{}},filename=path.resolve('miniprogram/services/beauty.js');
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module,setTimeout,clearTimeout,wx:{getDeviceInfo:()=>({platform:'ios'}),cloud:{callFunction:async()=>{
  cloudCalls++;return {result:{ok:true,data:{}}};
 }}},require:key=>key==='./auth'?{currentUser:()=>null}:key==='./points-pay'?f.client:
  key==='../utils/config'?{cloudEnvId:'env',paymentIntegration:{enabled:true}}:require(path.resolve(path.dirname(filename),key))});
 const result=await module.exports.call('pointSettings');
 assert.equal(result.packs[0].id,'p100');assert.equal(cloudCalls,0);
 assert.equal(f.request().path,'/v3-points/settings');
});
