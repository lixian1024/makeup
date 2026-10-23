const auth = require("./auth");
const { cloudEnvId, paymentIntegration } = require("../utils/config");
const pointsPay = require("./points-pay");
const referenceSamples = require("../data/catalog");
const generated = require("../data/generated-templates");
function localPreviewEnabled() {
  try {
    return wx.getDeviceInfo().platform === "devtools" &&
      wx.getAccountInfoSync().miniProgram.envVersion === "develop";
  } catch (_) { return false; }
}
const samples = localPreviewEnabled() ? generated : referenceSamples;
const localAssetCache = new Map();
function localAsset(url) {
  if (!url.startsWith("http://127.0.0.1:8767/files/")) return Promise.resolve(url);
  if (!localPreviewEnabled()) return Promise.reject(new Error("本机素材仅供开发工具预览"));
  if (!localAssetCache.has(url)) {
    const download = new Promise((resolve, reject) => wx.downloadFile({
      url, timeout: 10000,
      success: r => r.statusCode === 200 && r.tempFilePath ? resolve(r.tempFilePath) : reject(new Error("模板图片读取失败，请确认本机模板库已启动")),
      fail: () => reject(new Error("模板图片读取失败，请确认本机模板库已启动")),
    })).catch(error => {localAssetCache.delete(url); throw error;});
    localAssetCache.set(url, download);
  }
  return localAssetCache.get(url);
}
async function localTemplate(t) {return {...t, cover: await localAsset(t.cover)};}
async function localTemplates(items) {
  const result = new Array(items.length); let next = 0;
  await Promise.all(Array.from({length: Math.min(6, items.length)}, async () => {
    while (next < items.length) {const i = next++; result[i] = await localTemplate(items[i]);}
  }));
  return result;
}
async function previewTemplate(t) {
  const gallery = t.gallery && t.gallery.length ? t.gallery : [t.cover];
  const urls = await Promise.all(gallery.map(localAsset));
  wx.previewImage({urls});
}
function callFunction(action, data) {
  if (!wx.cloud) return Promise.reject(new Error("当前微信版本不支持云开发"));
  let deadline;
  const pending = wx.cloud
    .callFunction({
      name: "beautyV3",
      config: { env: cloudEnvId },
      data: Object.assign({}, data || {}, { action, imageFirst:true }),
    });
  // Only reads may time out and be retried; never repeat a billable submission.
  const result = ["getTask", "listTasks"].includes(action)
    ? Promise.race([pending, new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error("任务状态查询超时")), 15000);
      })])
    : pending;
  return result
    .then((res) => {
      const r = res.result || {};
      if (!r.ok) throw new Error(r.error || "服务暂时不可用");
      return r.data;
    })
    .catch((err) => {
      if (
        /FUNCTION_NOT_FOUND|FunctionName|function.*not.*found|-501000/i.test(
          err.message || err.errMsg || "",
        )
      )
        throw new Error("新版服务尚未部署，当前可浏览参考模板");
      throw new Error(err.message || err.errMsg || "网络连接失败，请稍后重试");
    }).finally(() => clearTimeout(deadline));
}
function call(action,data) {
  // The points page needs the active HTTP checkout's packs, not the separate
  // beautyV3 pricing/legacy-payment settings. Fetch it without a serial RPC.
  if (action === "pointSettings")
    return paymentIntegration?.enabled ? pointsPay.call("settings") : callFunction("settings",data);
  if (paymentIntegration?.enabled && ["purchase","getOrder","closeOrder"].includes(action)) return pointsPay.call(action,data);
  if (paymentIntegration?.enabled && action === "settings")
    return callFunction(action,data).then(async settings=>{
      try {return {...settings,...await pointsPay.call("settings")};}
      catch (_) {return {...settings,paymentEnabled:false,packs:[],paymentMessage:"积分购买暂未开通，请稍后再试。"};}
    });
  return callFunction(action,data);
}
// Hand the existing paid request from confirmation to detail. This removes the
// navigation + getTask round trip before image generation can start.
const taskStarts = new Map();
function currentOwner() { const u = auth.currentUser && auth.currentUser(); return u && (u.openid || u._id); }
function beginTask(task) {
  const owner = currentOwner(), existing = taskStarts.get(task.id);
  if (existing && existing.pending && existing.owner === owner) return existing.promise;
  const promise = call("runTask", {id:task.id});
  promise.catch(() => {});
  const entry = {owner, initial:task, promise, pending:true};
  taskStarts.set(task.id, entry);
  const clear = () => {entry.pending = false; if (taskStarts.get(task.id) === entry) taskStarts.delete(task.id);};
  promise.then(clear, clear);
  if (taskStarts.size > 10) taskStarts.delete(taskStarts.keys().next().value);
  return promise;
}
function initialTask(id) { const entry = taskStarts.get(id); return entry && entry.pending && entry.owner === currentOwner() ? entry.initial : undefined; }
function runTask(id) { const entry = taskStarts.get(id); return entry && entry.pending && entry.owner === currentOwner() ? entry.promise : call("runTask", {id}); }
function loggedIn() {
  return auth.isLoggedIn();
}
function ensureLogin() {
  if (loggedIn()) return true;
  const pages = getCurrentPages(),
    page = pages[pages.length - 1];
  if (page) {
    const query = Object.keys(page.options || {})
      .map(
        (k) =>
          encodeURIComponent(k) + "=" + encodeURIComponent(page.options[k]),
      )
      .join("&");
    wx.setStorageSync(
      "beautyReturnRoute",
      "/" + page.route + (query ? "?" + query : ""),
    );
  }
  wx.navigateTo({ url: "/pages/auth/auth" });
  return false;
}
// Only the public template list is cached; balances and paid actions stay live.
let catalogCache, catalogPending;
function catalog() {
  if (catalogPending) return catalogPending;
  if (catalogCache && Date.now() - catalogCache.time < 15000)
    return Promise.resolve(catalogCache.value);
  catalogPending = fetchCatalog().then(value => {
    if (!value.reference && !value.error)
      catalogCache = {time: Date.now(), value};
    else catalogCache = null;
    return value;
  }).finally(() => { catalogPending = null; });
  return catalogPending;
}
async function fetchCatalog() {
  let items = [], error = "";
  try { const r = await call("listTemplates"); items = r.items || [];
    if (r.authoritative) return {items, error:"", reference:false};
  }
  catch (e) { error = e.message; }
  if (localPreviewEnabled()) {
    const ids = new Set(items.map(t => t.id));
    if (items.length && generated.every(t => ids.has(t.id)))
      return {items, error: "", reference: false};
    let previews;
    try {previews = await localTemplates(generated.filter(t => !ids.has(t.id)));}
    catch (e) {return {items, error: e.message, reference: true};}
    return { items: items.concat(previews),
      error: "开发工具预览：120套实图待审核，本机模板库服务需开启；正式模板仍以云端为准。" + (error ? " " + error : ""), reference: true };
  }
  if (items.length) return {items, error: "", reference: false};
  return {items: referenceSamples, error: error || "正式模板尚未上架，以下为设计参考", reference: true};
}
async function getTemplate(id) {
  // A published template always wins over a local draft with the same ID.
  try { return await call("getTemplate", {id}); }
  catch (error) {
    if (/模板已下架或不存在/.test(error.message)) throw error;
    const local = samples.find(t => t.id === id);
    if (local) return local.pendingReview ? localTemplate(local) : local;
    throw error;
  }
}
function openTemplate(id) {
  wx.navigateTo({
    url: "/pages/template/template?id=" + encodeURIComponent(id),
  });
}
function openFlow(type, templateId) {
  wx.navigateTo({
    url:
      "/pages/flow/flow?type=" +
      encodeURIComponent(type || "") +
      (templateId ? "&templateId=" + encodeURIComponent(templateId) : ""),
  });
}
function showError(error) {
  wx.showToast({
    title: ((error && error.message) || "暂时无法完成，请重试").slice(0, 70),
    icon: "none",
    duration: 3500,
  });
}
module.exports = {
  call,
  beginTask,
  initialTask,
  runTask,
  catalog,
  getTemplate,
  previewTemplate,
  loggedIn,
  ensureLogin,
  openTemplate,
  openFlow,
  showError,
  samples,
  cloudEnvId,
};
