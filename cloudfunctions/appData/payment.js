const PRODUCT = Object.freeze({
  planCode: "member_monthly",
  productName: "小美妆主月度会员",
  amountFen: 5900,
  currency: "CNY",
  durationDays: 30
});

function orderNo(openid, now, random) {
  const stamp = (now || new Date()).toISOString().replace(/\D/g, "").slice(0, 14);
  const suffix = (random || Math.random()).toString(36).slice(2, 10).toUpperCase();
  const owner = String(openid || "").replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
  return `XMZ${stamp}${owner}${suffix}`.slice(0, 32);
}

function normalizePaymentStatus(status) {
  const allowed = ["created", "paying", "paid", "closed", "refunded", "failed"];
  return allowed.includes(status) ? status : "created";
}

module.exports = { PRODUCT, normalizePaymentStatus, orderNo };
