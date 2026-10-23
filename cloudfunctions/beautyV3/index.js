const cloud = require("wx-server-sdk");
const { createRepository } = require("./repository");
const { createProvider } = require("./provider");
const { createEngine } = require("./domain");
const { createWechatPay } = require("./wechat-pay");
const { GENERATION_BUDGET_MS } = require("./latency-budget");
const { presentForClient } = require("./client-presentation");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
// Confirmed release price; environment settings can explicitly override it.
let pricing = { diagnosis: 60, problem: 20 };
try {
  pricing = { ...pricing, ...JSON.parse(process.env.V3_PRICING_JSON || "{}") };
} catch (_) {}
// Provisional pack: RMB 10 / 100 points. Cloud settings can override it.
// An explicitly invalid override must disable sales, not fall back to a price.
let packs = require("./point-packs.json");
if (process.env.V3_POINT_PACKS_JSON !== undefined) {
  try { packs = JSON.parse(process.env.V3_POINT_PACKS_JSON); } catch (_) { packs = []; }
}
const dispatch = createEngine({
  payment: createWechatPay(cloud),
  packs,
  repo: createRepository(cloud.database()),
  provider: createProvider(cloud),
  pricing,
  inviteReward: Number(process.env.V3_INVITE_REWARD) || 0,
});
exports.main = async (event = {}) => {
  // Callback data alone is never trusted. Re-query WeChat before issuing points.
  if (!event.action && (event.outTradeNo || event.out_trade_no)) {
    try {
      await dispatch.reconcilePayment(event.outTradeNo || event.out_trade_no);
      return {errcode:0, errmsg:"ok"};
    } catch (error) {
      console.error("payment reconciliation failed", {message:error.message});
      return {errcode:1, errmsg:"支付核验尚未完成，请重试"};
    }
  }
  const started = Date.now();
  const action = event.Type === "Timer" ? "cleanup" : event.action;
  console.info("beautyV3 start", {action, taskId: event.id});
  try {
    if (event.Type === "Timer" && !cloud.getWXContext().OPENID)
      return { ok: true, data: await dispatch.cleanup({deadline:started + 29000}) };
    return {
      ok: true,
      data: presentForClient(await dispatch(cloud.getWXContext().OPENID, event, {deadline: started + (action === "runTask" ? GENERATION_BUDGET_MS : action === "runTutorial" ? 29000 : 24000)}), event.imageFirst === true),
    };
  } catch (error) {
    console.error("beautyV3 failed", {
      action: event.action,
      message: error.message,
    });
    return { ok: false, error: error.message || "服务暂时不可用" };
  } finally {
    console.info("beautyV3 end", {action, taskId: event.id, elapsedMs: Date.now() - started});
  }
};
