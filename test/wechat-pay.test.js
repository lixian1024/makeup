const test=require('node:test');const assert=require('node:assert/strict');
const {createWechatPay}=require('../cloudfunctions/beautyV3/wechat-pay');
test('cloud payment binds the mini-program payer through subAppid and subOpenid',async()=>{
 let sent;const adapter=createWechatPay({cloudPay:{unifiedOrder:async o=>{sent=o;return {returnCode:'SUCCESS',resultCode:'SUCCESS',payment:{paySign:'signature'}};}}}, {WECHAT_PAY_ENV_ID:'env'});
 await adapter.create({orderNo:'order',amountFen:600,productName:'100积分',subMchId:'123456',appid:'wx-app',openid:'payer'});
 assert.equal(sent.subAppid,'wx-app');assert.equal(sent.subOpenid,'payer');assert.equal(sent.openid,undefined);
 assert.equal(sent.totalFee,600);assert.equal(sent.functionName,'beautyV3');
});
test('cloud query and close use SDK snake-case parameters and query responses normalize',async()=>{
 const calls=[];const adapter=createWechatPay({cloudPay:{
  queryOrder:async o=>{calls.push(o);return {return_code:'SUCCESS',result_code:'SUCCESS',trade_state:'SUCCESS',total_fee:600,sub_appid:'wx-app',sub_openid:'payer'};},
  closeOrder:async o=>{calls.push(o);return {returnCode:'SUCCESS',resultCode:'SUCCESS'};}
 }});
 const order={orderNo:'o',subMchId:'123456'};const result=await adapter.query(order);await adapter.close(order);
 for(const args of calls){assert.equal(args.sub_mch_id,'123456');assert.equal(args.out_trade_no,'o');assert.match(args.nonce_str,/^[a-f0-9]{32}$/);}
 assert.equal(result.tradeState,'SUCCESS');assert.equal(result.totalFee,600);assert.equal(result.subAppid,'wx-app');assert.equal(result.subOpenid,'payer');
});
