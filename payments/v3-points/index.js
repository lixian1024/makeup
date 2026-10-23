const {createIntegrationService} = require('./service');
const integration = require('./integration.json');
let service;
function getService() {
  if (service) return service;
  const cloud = require('wx-server-sdk');
  cloud.init({env:integration.envId});
  const {createRepository} = require('./shared/repository');
  const {createPointPayments} = require('./shared/points-payment');
  const {payConfig,validateConfig} = require('../config/config');
  const PayService = require('../services/payService');
  let packs=require('./shared/point-packs.json');
  if (process.env.V3_POINT_PACKS_JSON !== undefined) {
    try {packs=JSON.parse(process.env.V3_POINT_PACKS_JSON);} catch (_) {packs=[];}
  }
  const valid=validateConfig().length === 0 && payConfig.appId === integration.appId && payConfig.mchId === integration.merchantId;
  service=createIntegrationService({repo:createRepository(cloud.database()),payService:new PayService(),createPointPayments,
    identity:{appid:payConfig.appId,subMchId:payConfig.mchId},enabled:process.env.V3_PAYMENT_ENABLED === 'true' && valid,packs});
  return service;
}
module.exports={handle:(action,req)=>getService().handle(action,req),callback:params=>getService().callback(params)};
