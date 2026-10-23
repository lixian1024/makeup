const {cloudEnvId,paymentIntegration}=require('../utils/config');
function call(action,data) {
  if (!paymentIntegration?.enabled || !wx.cloud?.callHTTPFunction)
    return Promise.reject(new Error('当前微信版本或支付服务暂不可用'));
  return new Promise((resolve,reject)=>{
    wx.cloud.callHTTPFunction({
      name:paymentIntegration.functionName,config:{env:cloudEnvId},
      path:'/v3-points/'+action,method:'POST',header:{'Content-Type':'application/json'},data:data || {},
      success(response) {
        let body=response.data;
        if (typeof body === 'string') {try {body=JSON.parse(body);} catch (_) {body=null;}}
        if (response.statusCode !== 200 || body?.ok !== true)
          return reject(new Error(body?.error || '积分支付服务尚未接入或暂不可用'));
        resolve(body.data);
      },
      fail:error=>reject(new Error(error.errMsg || '支付服务连接失败，请查询原订单')),
    });
  });
}
module.exports={call};
