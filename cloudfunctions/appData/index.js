const cloud = require("wx-server-sdk");
const {verifiedPhone,publicUser,nicknameFor}=require('./phone-login');
const { publicTemplate, validateAnalysisResult, validateProfile } = require("./validation");
const { monthKey, planFor } = require("./entitlements");
const { PRODUCT, orderNo } = require("./payment");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const COLLECTIONS = {
  users: "users",
  profiles: "user_profiles",
  analyses: "analysis_records",
  templates: "makeup_templates",
  memberships: "memberships",
  orders: "payment_orders",
  consents: "user_consents"
};

function now() { return db.serverDate(); }
function cleanText(value, max) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function safeObject(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }

async function ensureUser(openid, phone, inviteCode) {
 return db.runTransaction(async tx => {
  const collection = tx.collection(COLLECTIONS.users);
  const read = async (collectionName, id) => {
    try { return (await tx.collection(collectionName).doc(id).get()).data || null; }
    catch (error) {
      if (/not exist|not found|DOCUMENT_NOT_EXIST|-502005/i.test(error.message || error.errMsg || '')) return null;
      throw error;
    }
  };
  const existing = await read(COLLECTIONS.users, openid);
  if (existing) {
    if (existing.status !== 'active') throw new Error('账户不可用，请联系管理员');
    const patch = { ...phone,nickname:nicknameFor(existing),phoneVerifiedAt:now(),loginConsentVersion:'2026-10-21',lastLoginAt: now(), updatedAt: now() };
    await collection.doc(openid).update({ data: patch });
    return Object.assign({}, existing, patch);
  }
  const doc = {
    openid: openid,
    nickname: "小美",
    ...phone,phoneVerifiedAt:now(),loginConsentVersion:'2026-10-21',
    status: "active",
    membership: { planCode: "free", status: "free", expiresAt: null },
    lastLoginAt: now(), createdAt: now(), updatedAt: now()
  };
  // Attribution is fixed by the server at first registration. A later login
  // never changes it, and the caller cannot provide an inviter's OpenID.
  const code = typeof inviteCode === 'string' && /^[a-f0-9]{24}$/.test(inviteCode) ? inviteCode : '';
  if (code) {
    const invitation = await read('v3_invite_codes', code);
    if (invitation && invitation.openid !== openid) {
      const inviter = await read(COLLECTIONS.users, invitation.openid);
      if (inviter && inviter.status === 'active') doc.registrationInviteCode = code;
    }
  }
  await collection.doc(openid).set({ data: doc });
  return Object.assign({ _id: openid }, doc);
 });
}

async function listOwned(collectionName, openid, event, sortField) {
  const limit = Math.min(Math.max(Number(event.limit) || 20, 1), 50);
  const skip = Math.max(Number(event.offset) || 0, 0);
  const field = sortField || "createdAt";
  const result = await db.collection(collectionName).where({ openid: openid })
    .orderBy(field, "desc").skip(skip).limit(limit + 1).get();
  const hasMore = result.data.length > limit;
  return { items: result.data.slice(0, limit), nextOffset: hasMore ? skip + limit : null };
}

async function getUser(openid) {
  try { return (await db.collection(COLLECTIONS.users).doc(openid).get()).data || null; }
  catch (error) { return null; }
}

async function latestMembership(openid) {
  const result = await db.collection(COLLECTIONS.memberships).where({ openid, status: "active" }).orderBy("expiresAt", "desc").limit(1).get();
  return result.data[0] || null;
}

async function membershipView(openid) {
  const membership = await latestMembership(openid);
  const plan = planFor(membership);
  const key = monthKey();
  let used = 0;
  try { const counter = (await db.collection("usage_counters").doc(`${openid}_${key}`).get()).data; used = Number(counter && counter.used) || 0; } catch (error) { used = 0; }
  return {
    planCode: plan.planCode,
    status: plan.planCode === "free" ? "free" : "active",
    expiresAt: plan.planCode === "free" ? null : membership.expiresAt,
    entitlements: Object.assign({}, plan, { month: key, analysisUsed: used, analysisRemaining: Math.max(0, plan.monthlyAnalysisLimit - used) })
  };
}

exports.main = async function (event) {
  const context = cloud.getWXContext();
  const openid = context.OPENID;
  const action = event && event.action;
  if (!openid) return { ok: false, error: "无法获取微信用户身份" };
  try {
    if (action === "login") {
      if (event.agreed !== true) throw new Error('请先阅读并同意服务条款与隐私政策');
      const phone = await verifiedPhone(cloud,event.phoneCode,openid,context.APPID);
      const user = await ensureUser(openid, phone, event.inviteCode);
      return { ok: true, data: { user: publicUser(user) } };
    }
    if (action === "session") {
      const user = await getUser(openid);
      const authenticated=Boolean(user && user.status === 'active' && user.phoneVerified === true);
      return { ok: true, data: { authenticated, user:authenticated ? publicUser(user) : null } };
    }
    if (action === "latestAnalysis") {
      const result = await db.collection(COLLECTIONS.analyses).where({ openid: openid, type: "face_geometry" }).orderBy("createdAt", "desc").limit(1).get();
      return { ok: true, data: result.data[0] || null };
    }
    if (action === "listHistory") return { ok: true, data: await listOwned(COLLECTIONS.analyses, openid, event, "createdAt") };
    if (action === "getAnalysis") {
      const result = await db.collection(COLLECTIONS.analyses).doc(cleanText(event.id, 64)).get();
      if (!result.data || result.data.openid !== openid) throw new Error("记录不存在或无权访问");
      return { ok: true, data: result.data };
    }
    if (action === "saveAnalysis") {
      const type = event.type === "makeup_review" ? "makeup_review" : "face_geometry";
      const result = validateAnalysisResult(type, event.result);
      const added = await db.collection(COLLECTIONS.analyses).add({ data: {
        openid: openid, type: type, status: "completed", result: result,
        modelVersion: cleanText(event.modelVersion, 40) || "qwen3.6-plus",
        createdAt: now(), updatedAt: now()
      }});
      return { ok: true, data: { id: added._id } };
    }
    if (action === "listTemplates") {
      const plan = planFor(await latestMembership(openid));
      const query = db.collection(COLLECTIONS.templates).where({ status: "published" });
      const result = await query.orderBy("sortOrder", "asc").limit(100).get();
      const items = result.data.filter((item) => plan.templateAccess === "member" || item.accessLevel !== "member").map(publicTemplate);
      return { ok: true, data: { items, accessLevel: plan.templateAccess } };
    }
    if (action === "getProfile") {
      try { return { ok: true, data: (await db.collection(COLLECTIONS.profiles).doc(openid).get()).data || null }; }
      catch (error) { return { ok: true, data: null }; }
    }
    if (action === "updateProfile") {
      const data = validateProfile(safeObject(event.profile));
      data.updatedAt = now();
      let exists = false;
      try { exists = Boolean((await db.collection(COLLECTIONS.profiles).doc(openid).get()).data); } catch (error) { exists = false; }
      if (exists) await db.collection(COLLECTIONS.profiles).doc(openid).update({ data: data });
      else await db.collection(COLLECTIONS.profiles).doc(openid).set({ data: Object.assign({ openid: openid, createdAt: now() }, data) });
      return { ok: true, data: { saved: true } };
    }
    if (action === "clearProfile") {
      try { await db.collection(COLLECTIONS.profiles).doc(openid).remove(); } catch (error) {
        if (!/not exist|not found/i.test(error.message || "")) throw error;
      }
      return { ok: true, data: { cleared: true } };
    }
    if (action === "listOrders") return { ok: true, data: await listOwned(COLLECTIONS.orders, openid, event, "createdAt") };
    if (action === "membership") return { ok: true, data: await membershipView(openid) };
    if (action === "createPaymentOrder") {
      const requestId = cleanText(event.requestId, 80);
      if (!requestId) throw new Error("支付请求标识不能为空");
      const functionName = cleanText(process.env.WECHAT_PAY_FUNCTION_NAME, 80);
      const functionPath = cleanText(process.env.WECHAT_PAY_ORDER_PATH, 120) || "/wx-pay/wxpay_order";
      if (!functionName) throw new Error("微信支付集成中心尚未配置，请联系管理员");
      const duplicate = await db.collection(COLLECTIONS.orders).where({ openid, requestId }).limit(1).get();
      let order = duplicate.data[0];
      if (!order) {
        order = {
          openid, requestId, orderNo: orderNo(openid), productName: PRODUCT.productName,
          planCode: PRODUCT.planCode, amountFen: PRODUCT.amountFen, currency: PRODUCT.currency,
          status: "created", paymentMethod: "wechat_pay", createdAt: now(), updatedAt: now()
        };
        const added = await db.collection(COLLECTIONS.orders).add({ data: order });
        order._id = added._id;
      }
      return { ok: true, data: { orderNo: order.orderNo, amountFen: PRODUCT.amountFen, currency: PRODUCT.currency, description: PRODUCT.productName, functionName, functionPath } };
    }
    if (action === "markPaymentStarted") {
      const id = cleanText(event.orderNo, 40);
      const result = await db.collection(COLLECTIONS.orders).where({ openid, orderNo: id }).limit(1).get();
      const order = result.data[0];
      if (!order || !["created", "paying"].includes(order.status)) throw new Error("订单不存在或状态不可支付");
      await db.collection(COLLECTIONS.orders).doc(order._id).update({ data: { status: "paying", updatedAt: now() } });
      return { ok: true, data: { accepted: true } };
    }
    if (action === "recordConsent") {
      await db.collection(COLLECTIONS.consents).add({ data: { openid: openid, version: cleanText(event.version, 30), source: cleanText(event.source, 30), createdAt: now() } });
      return { ok: true, data: { recorded: true } };
    }
    return { ok: false, error: "未知操作" };
  } catch (error) {
    console.error("appData failed", { action: action, message: error.message });
    return { ok: false, error: error.message || "服务暂时不可用" };
  }
};
