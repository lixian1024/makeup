const test=require('node:test');const assert=require('node:assert/strict');
const {createIntegrationService}=require('../payments/v3-points/service');
const {createPointPayments}=require('../cloudfunctions/beautyV3/points-payment');
function fixture(){
 const rows=new Map([['users/alice',{status:'active',phoneVerified:true}],['users/bob',{status:'active',phoneVerified:true}]]);let chain=Promise.resolve(),calls=0;
 const repo={get:async(c,id)=>structuredClone(rows.get(c+'/'+id)||null),put:async(c,id,v)=>rows.set(c+'/'+id,structuredClone(v)),
 transaction(fn){const next=chain.then(()=>fn(repo));chain=next.catch(()=>{});return next;}};
 let status={status:200,data:{trade_state:'NOTPAY'}};
 const service={unifiedOrder:async p=>{calls++;assert.equal(p.amount.total,1000);assert.equal(p.payer.openid,'alice');return {status:200,data:{timeStamp:'1',nonceStr:'n',package:'prepay_id=wx',signType:'RSA',paySign:'sig'}};},queryOrderByOutTradeNo:async()=>{calls++;return structuredClone(status);},closeOrder:async()=>({status:204})};
 const api=createIntegrationService({repo,payService:service,createPointPayments,identity:{appid:'wxf4c28b525bc9c715',subMchId:'1749332781'},enabled:true,packs:[{id:'p100',name:'100积分',points:100,amountFen:1000}]});
 const req=(action,body={},openid='alice')=>api.handle(action,{headers:{'x-wx-source':'wx_client','x-wx-openid':openid},body});
 const paid=o=>{status={status:200,data:{appid:'wxf4c28b525bc9c715',mchid:'1749332781',out_trade_no:o.orderNo,trade_state:'SUCCESS',transaction_id:'tx1',amount:{total:1000,currency:'CNY'},payer:{openid:'alice'}}};};
 return {api,repo,req,paid,service,calls:()=>calls};
}
test('phone login is required for new purchases while existing orders remain recoverable',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'before',packId:'p100'});
 await f.repo.put('users','alice',{status:'active'});const before=f.calls();
 await assert.rejects(f.req('purchase',{requestId:'after',packId:'p100'}),/手机号/);assert.equal(f.calls(),before);
 f.paid(o);const old=await f.req('getOrder',{orderNo:o.orderNo});assert.equal(old.status,'paid');
 assert.equal((await f.repo.get('v3_wallets','alice')).available,200);
});
test('integration uses the saved RMB 10 price and actual merchant service rather than client values',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'r1',packId:'p100',amountFen:1,points:9999,payer:{openid:'bob'}});
 assert.equal(o.amountFen,1000);assert.equal(o.points,100);assert.equal(o.payment.signType,'RSA');
 f.paid(o);await Promise.all([f.req('getOrder',{orderNo:o.orderNo}),f.api.callback({out_trade_no:o.orderNo,amount:{total:1}})]);
 assert.equal((await f.repo.get('v3_wallets','alice')).available,200);
});
test('integration rejects body identity and forged JWT even inside an SCF process',async()=>{
 const f=fixture();
 for(const headers of [{},{authorization:'Bearer unsigned.jwt.token'},{'x-wx-openid':'alice'}])
  await assert.rejects(f.api.handle('purchase',{headers,body:{openid:'alice',requestId:'r',packId:'p100'}}),/微信身份|来源/);
 assert.equal(f.calls(),0);
});
test('integration checks order ownership before querying WeChat and does not trust callback success',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'r',packId:'p100'}),before=f.calls();
 await assert.rejects(f.req('getOrder',{orderNo:o.orderNo},'bob'),/无权|不存在/);assert.equal(f.calls(),before);
 await assert.rejects(f.api.callback({out_trade_no:o.orderNo,trade_state:'SUCCESS',amount:{total:1000}}),/确认|稍后/);
 assert.equal(await f.repo.get('v3_wallets','alice'),null);
});
test('payment callback failure propagates so the platform can retry',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'r',packId:'p100'});f.service.queryOrderByOutTradeNo=async()=>{throw new Error('temporary');};
 await assert.rejects(f.api.callback({out_trade_no:o.orderNo}),/temporary/);
});
test('integration callback ignores legacy orders and disabled sales expose no packs',async()=>{
 const f=fixture();assert.equal(await f.api.callback({out_trade_no:'legacy-membership'}),null);
 const api=createIntegrationService({repo:f.repo,payService:f.service,createPointPayments,identity:{appid:'app',subMchId:'merchant'},enabled:false,packs:[{id:'p100',name:'100积分',points:100,amountFen:1000}]});
 assert.equal((await api.handle('settings',{headers:{},body:{}})).paymentEnabled,false);
});
test('generic merchant operations are blocked even when Express accepts mixed-case paths',()=>{
 const {guardLegacy}=require('../payments/v3-points/guard');
 for(const path of ['/wx-pay/wxpay_refund','/WX-PAY/wxpay_refund','/Wx-Pay/wxpay_transfer']){
  let next=false,status;
  guardLegacy({path,body:{}},{status:s=>{status=s;return {json(){}};}},()=>next=true);
  assert.equal(status,403,path);assert.equal(next,false,path);
 }
 let callback=false;guardLegacy({path:'/wx-pay/unifiedOrderTrigger',body:{}},{},()=>callback=true);assert.equal(callback,true);
});
test('merchant service awaits settlement before acknowledging a successful callback',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');let release;
 class OrderService {handlerUnifiedTrigger(){return new Promise(resolve=>release=resolve);}}
 const ctx={module:{exports:{}},console:{log(){},info(){},error(){}},require:key=>key.includes('config')?{signMode:'gateway',payConfig:{}}:key.includes('sdkStrategy')?class {}:OrderService};
 vm.runInNewContext(fs.readFileSync('payments/services/payService.js','utf8'),ctx);
 const service=new ctx.module.exports();let acknowledged=false;
 const pending=service.handlePayCallback({decryptedData:{out_trade_no:'V3test'}}).then(()=>acknowledged=true);
 await new Promise(setImmediate);assert.equal(acknowledged,false);release(true);await pending;assert.equal(acknowledged,true);
});
test('actual SDK ORDER_NOT_EXIST errors allow a failed prepay order to be queried and closed',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'failed-prepay',packId:'p100'});
 f.service.queryOrderByOutTradeNo=async()=>({status:404,error:'{"code":"ORDER_NOT_EXIST","message":"订单不存在"}'});
 f.service.closeOrder=async()=>({status:404,errRaw:{response:{text:'{"code":"ORDER_NOT_EXIST"}'}}});
 assert.equal((await f.req('getOrder',{orderNo:o.orderNo})).status,'paying');
 assert.equal((await f.req('closeOrder',{orderNo:o.orderNo})).status,'closed');
});
test('successful callback is retried if the authoritative query has not reached SUCCESS yet',async()=>{
 const f=fixture(),o=await f.req('purchase',{requestId:'query-lag',packId:'p100'});
 await assert.rejects(f.api.callback({out_trade_no:o.orderNo,trade_state:'SUCCESS'}),/确认|稍后/);
 f.paid(o);assert.equal((await f.api.callback({out_trade_no:o.orderNo,trade_state:'SUCCESS'})).status,'paid');
});
