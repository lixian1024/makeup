const crypto = require('crypto');
// wx-server-sdk uses camelCase on unifiedOrder, snake_case on queryOrder.
function createWechatPay(cloud, env = process.env) {
  const identity = () => ({appid:env.WECHAT_PAY_APPID || '',subMchId:env.WECHAT_PAY_SUB_MCH_ID || ''});
  const envId = env.WECHAT_PAY_ENV_ID || env.TCB_ENV || env.SCF_NAMESPACE;
  return {
    identity,
    ready: () => Boolean(env.V3_PAYMENT_ENABLED === 'true' && /^wx[a-zA-Z0-9]+$/.test(identity().appid) &&
      /^\d{6,20}$/.test(identity().subMchId) && envId && cloud.cloudPay?.unifiedOrder && cloud.cloudPay?.queryOrder && cloud.cloudPay?.closeOrder),
    async create(order) {
      const r = await cloud.cloudPay.unifiedOrder({
        body:'小美妆主-'+order.productName,outTradeNo:order.orderNo,spbillCreateIp:'127.0.0.1',
        subMchId:order.subMchId,subAppid:order.appid,subOpenid:order.openid,totalFee:order.amountFen,
        envId,functionName:'beautyV3',tradeType:'JSAPI',nonceStr:crypto.randomBytes(16).toString('hex'),
      });
      if (r.returnCode !== 'SUCCESS' || r.resultCode !== 'SUCCESS' || !r.payment?.paySign)
        throw new Error('微信支付下单失败，请到订单中查询后重试');
      return r.payment;
    },
    async close(order) {
      const r = await cloud.cloudPay.closeOrder({sub_mch_id:order.subMchId,out_trade_no:order.orderNo,nonce_str:crypto.randomBytes(16).toString('hex')});
      if ((r.returnCode ?? r.return_code) !== 'SUCCESS' || (r.resultCode ?? r.result_code) !== 'SUCCESS')
        throw new Error('微信订单关闭未完成');
    },
    async query(order) {
      const r = await cloud.cloudPay.queryOrder({sub_mch_id:order.subMchId,out_trade_no:order.orderNo,nonce_str:crypto.randomBytes(16).toString('hex')});
      // CloudPay responses differ between SDK versions; normalize only at the boundary.
      const value=(camel,snake)=>r[camel] ?? r[snake];
      return Object.fromEntries([
        ['returnCode','return_code'],['resultCode','result_code'],['errCode','err_code'],['tradeState','trade_state'],
        ['outTradeNo','out_trade_no'],['totalFee','total_fee'],['feeType','fee_type'],['subMchId','sub_mch_id'],
        ['subAppid','sub_appid'],['appid','appid'],['subOpenid','sub_openid'],['openid','openid'],['transactionId','transaction_id'],
      ].map(([camel,snake])=>[camel,value(camel,snake)]));
    },
  };
}
module.exports = { createWechatPay };
