const crypto = require('crypto');
const orderPattern = /^V3[a-f0-9]{30}$/;
function responseData(result) {
  const raw = result?.data ?? result?.error ?? result?.errRaw?.response?.text;
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw === 'string') {try {return JSON.parse(raw);} catch (_) {}}
  return {};
}
function createIntegrationService({repo, payService, createPointPayments, identity, enabled, packs, clock = Date.now}) {
  const hash = v => crypto.createHash('sha256').update(v).digest('hex').slice(0,40);
  const wallet = async (tx, openid) => {
    let balance = await tx.get('v3_wallets',openid);
    if (!balance) {
      balance = {available:100,held:0,spent:0,createdAt:clock()};
      await tx.put('v3_wallets',openid,balance);
      await tx.put('v3_ledger',hash(openid+'register'),{openid,amount:100,label:'注册赠送',createdAt:clock()});
    }
    return balance;
  };
  const payment = {
    ready: () => enabled === true,
    identity: () => ({...identity}),
    async create(order) {
      const result = await payService.unifiedOrder({
        appid:order.appid,mchid:order.subMchId,description:'小美妆主-'+order.productName,
        out_trade_no:order.orderNo,amount:{total:order.amountFen,currency:order.currency},
        payer:{openid:order.openid},
      },'jsapi');
      if (result.status !== 200 || !result.data?.paySign || result.data.signType !== 'RSA')
        throw new Error('微信支付下单失败，请先查询订单');
      return {...result.data,timeStamp:String(result.data.timeStamp)};
    },
    async query(order) {
      const result = await payService.queryOrderByOutTradeNo({out_trade_no:order.orderNo});
      if (result.status === 404 && responseData(result).code === 'ORDER_NOT_EXIST')
        return {returnCode:'SUCCESS',resultCode:'FAIL',errCode:'ORDERNOTEXIST'};
      const r=responseData(result);
      if (result.status !== 200 || typeof r.trade_state !== 'string') throw new Error('微信订单查询暂不可用');
      if (r.trade_state === 'SUCCESS' && r.amount?.currency !== 'CNY') throw new Error('微信订单币种校验失败');
      return {returnCode:'SUCCESS',resultCode:'SUCCESS',tradeState:r.trade_state,
        outTradeNo:r.out_trade_no,totalFee:r.amount?.total,feeType:r.amount?.currency,
        subMchId:r.mchid,appid:r.appid,openid:r.payer?.openid,transactionId:r.transaction_id};
    },
    async close(order) {
      const result = await payService.closeOrder({out_trade_no:order.orderNo});
      if (![200,204].includes(result.status) && !(result.status === 404 && responseData(result).code === 'ORDER_NOT_EXIST'))
        throw new Error('微信订单尚未关闭');
    },
  };
  const payments = createPointPayments({repo,payment,packs,wallet,clock});
  async function handle(action,req) {
    if (action === 'settings') return payments.settings();
    if (!['purchase','getOrder','closeOrder'].includes(action)) throw new Error('不支持的积分支付操作');
    // Only the mini-program gateway's identity is accepted. Never fall back to
    // body.payer/openid, unsigned JWT payloads, or the fact this runs on SCF.
    const h=req.headers || {}, openid=h['x-wx-openid'];
    if (!['wx_client','wx_devtools'].includes(h['x-wx-source']) && h['x-authmethod'] !== 'WX_SERVER_AUTH')
      throw new Error('请通过微信小程序支付入口访问，无法验证请求来源');
    if (typeof openid !== 'string' || !openid) throw new Error('无法获取微信身份');
    const user=await repo.get('users',openid);
    if (!user || user.status !== 'active') throw new Error('请先登录');
    const body=req.body || {};
    if (action === 'purchase' && user.phoneVerified !== true) throw new Error('请先通过微信手机号登录');
    if (action === 'purchase') return payments.purchase(openid,body);
    if (action === 'getOrder') return payments.getOrder(openid,body.orderNo);
    return payments.closeOrder(openid,body.orderNo);
  }
  async function callback(params) {
    if (!orderPattern.test(params?.out_trade_no || '')) return null;
    // Even an injected ParsedContent cannot issue points: query the merchant
    // service directly and match the immutable order before settlement.
    const order=await payments.reconcile(params.out_trade_no);
    if (params.trade_state === 'SUCCESS' && order.status !== 'paid') throw new Error('微信付款尚未确认，请稍后重试');
    return order;
  }
  return {handle,callback};
}
module.exports = {createIntegrationService};
