// This new integration serves points, not the template's unrestricted generic
// payment/refund/transfer console. Keep callback routes available.
function guardLegacy(req,res,next) {
  const body=req.body || {}, path=(req.path || req.url || '').split('?')[0].toLowerCase().replace(/\/+$/,'');
  const action=String(body._action || body.path || '').split('/').pop().toLowerCase();
  const callbacks=new Set(['unifiedordertrigger','refundtrigger','transfertrigger']);
  if ((path.startsWith('/wx-pay/') && !callbacks.has(path.split('/').pop())) || action.startsWith('wxpay_'))
    return res.status(403).json({ok:false,error:'请使用积分购买入口'});
  next();
}
module.exports={guardLegacy};
