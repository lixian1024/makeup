const crypto = require('crypto');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const orderView = o => Object.fromEntries(['id','orderNo','packId','productName','amountFen','points','currency','status','createdAt','paidAt'].filter(k => o[k] !== undefined).map(k => [k,o[k]]));
function validPacks(packs) {
  return Array.isArray(packs) && packs.length > 0 && packs.length <= 20 &&
    new Set(packs.map(p => p?.id)).size === packs.length && packs.every(p =>
      p && typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(p.id) &&
      typeof p.name === 'string' && p.name.trim().length > 0 && p.name.length <= 60 &&
      Number.isSafeInteger(p.points) && p.points > 0 && p.points <= 1000000 &&
      Number.isSafeInteger(p.amountFen) && p.amountFen > 0 && p.amountFen <= 1000000);
}
function createPointPayments({repo, payment, packs = [], wallet, clock = Date.now}) {
  async function settings() {
    const config = await repo.get('v3_settings','point-packs');
    const list = config ? config.packs : packs;
    const enabled = Boolean(payment?.ready() && (!config || config.enabled === true) && validPacks(list));
    return {paymentEnabled:enabled,
      paymentMessage:enabled ? '使用微信支付购买积分，支付确认后自动到账。' : '积分购买暂未开通，目前可使用注册赠送积分。',
      packs:enabled ? list.map(({id,name,points,amountFen})=>({id,name,points,amountFen,amountText:(amountFen/100).toFixed(2)})) : []};
  }
  async function reconcile(orderNo) {
    const order = await repo.get('v3_orders',orderNo);
    if (!order) throw new Error('订单不存在');
    if (order.status === 'paid' || order.status === 'closed') return orderView(order);
    if (!payment) throw new Error('支付查询暂不可用，请稍后刷新订单');
    // Neither callback payloads nor client payment success are proof of payment.
    const r = await payment.query(order);
    if (r.returnCode !== 'SUCCESS' || r.resultCode !== 'SUCCESS') {
      if (r.errCode === 'ORDERNOTEXIST') return orderView(order);
      throw new Error('微信订单查询失败，请稍后刷新订单');
    }
    if (r.tradeState !== 'SUCCESS') {
      if (['CLOSED','REVOKED','PAYERROR'].includes(r.tradeState)) {
        return repo.transaction(async tx => {
          const latest = await tx.get('v3_orders',orderNo);
          if (latest.status !== 'paid') {latest.status='closed';await tx.put('v3_orders',orderNo,latest);}
          return orderView(latest);
        });
      }
      return orderView(order);
    }
    if (r.outTradeNo !== orderNo || Number(r.totalFee) !== order.amountFen ||
        (r.feeType || 'CNY') !== order.currency ||
        r.subMchId !== order.subMchId || (r.subAppid || r.appid) !== order.appid ||
        (r.subOpenid || r.openid) !== order.openid || !r.transactionId)
      throw new Error('微信支付订单校验失败，请联系支持');
    return repo.transaction(async tx => {
      const latest = await tx.get('v3_orders',orderNo);
      if (latest.status === 'paid') return orderView(latest);
      const transactionKey = digest('wechat:'+r.transactionId).slice(0,40);
      const used = await tx.get('v3_payment_transactions',transactionKey);
      if (used && used.orderNo !== orderNo) throw new Error('微信交易号已关联其他订单');
      const balance = await wallet(tx, latest.openid);
      balance.available += latest.points;
      latest.status='paid'; latest.paidAt=clock();latest.transactionId=r.transactionId;
      await tx.put('v3_wallets',latest.openid,balance);
      await tx.put('v3_ledger',digest('purchase:'+orderNo).slice(0,40),{
        openid:latest.openid,orderNo,amount:latest.points,label:'购买 '+latest.productName,createdAt:latest.paidAt});
      await tx.put('v3_payment_transactions',transactionKey,{orderNo});
      await tx.put('v3_orders',orderNo,latest);
      return orderView(latest);
    });
  }
  async function purchase(openid,e) {
    if (typeof e.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(e.requestId)) throw new Error('支付请求标识无效');
    const orderNo='V3'+digest(openid+':'+e.requestId).slice(0,30);
    let order=await repo.get('v3_orders',orderNo);
    if (order && order.packId !== e.packId) throw new Error('支付请求已用于其他订单');
    if (order && ['paid','closed'].includes(order.status)) return orderView(order);
    const s=await settings();
    if (!s.paymentEnabled) throw new Error('积分购买尚未开通，未创建订单或扣款');
    const pack=s.packs.find(p=>p.id===e.packId);
    if (!order && !pack) throw new Error('积分包已下架，请刷新后重试');
    if (!order) {
      order=await repo.transaction(async tx=>{
        const existing=await tx.get('v3_orders',orderNo);
        if (existing) {
          if (existing.packId !== e.packId) throw new Error('支付请求已用于其他订单');
          return existing;
        }
        const row={id:orderNo,orderNo,openid,packId:pack.id,productName:pack.name,
          amountFen:pack.amountFen,points:pack.points,currency:'CNY',status:'created',createdAt:clock(),...payment.identity()};
        await tx.put('v3_orders',orderNo,row);return row;
      });
    }
    if (order.status==='paid') return orderView(order);
    if (order.status==='closed') throw new Error('订单已关闭，请重新选择积分包');
    if (order.payment && (!Number.isFinite(order.paymentCreatedAt) || clock()-order.paymentCreatedAt >= 90*60*1000))
      return closeOrder(openid,orderNo);
    const params=order.payment || await payment.create(order);
    // A delayed prepay response must never overwrite an already settled order.
    order=await repo.transaction(async tx=>{
      const latest=await tx.get('v3_orders',orderNo);
      if (latest.status==='created' || latest.status==='paying') {
        latest.payment=params;latest.paymentCreatedAt=latest.paymentCreatedAt ?? clock();latest.status='paying';await tx.put('v3_orders',orderNo,latest);
      }
      return latest;
    });
    return {...orderView(order),...(order.status==='paying'?{payment:params}:{})};
  }
  async function getOrder(openid,orderNo) {
    if (typeof orderNo !== 'string' || !/^V3[a-f0-9]{30}$/.test(orderNo)) throw new Error('订单不存在');
    const order=await repo.get('v3_orders',orderNo);
    if (!order || order.openid !== openid) throw new Error('订单不存在或无权访问');
    return reconcile(orderNo);
  }
  async function closeOrder(openid,orderNo) {
    const current = await getOrder(openid,orderNo);
    if (current.status === 'paid' || current.status === 'closed') return current;
    const order = await repo.get('v3_orders',orderNo);
    try {await payment.close(order);}
    catch (error) {
      // Payment may have succeeded between the query and the close request.
      const fresh = await reconcile(orderNo);
      if (fresh.status === 'paid' || fresh.status === 'closed') return fresh;
      throw new Error('订单尚未关闭，请稍后查询，勿重新付款');
    }
    // Successful WeChat close is authoritative; a client cancellation is not.
    return repo.transaction(async tx => {
      const latest = await tx.get('v3_orders',orderNo);
      if (latest.status !== 'paid') {latest.status='closed';await tx.put('v3_orders',orderNo,latest);}
      return orderView(latest);
    });
  }
  return {settings,purchase,getOrder,closeOrder,reconcile,orderView};
}
module.exports = { createPointPayments, validPacks };
