const { cloudEnvId, apiFunctionName } = require("../utils/config");

function call(action, data) {
  if (!wx.cloud) return Promise.reject(new Error("当前微信版本不支持云开发"));
  return wx.cloud.callFunction({
    name: apiFunctionName,
    config: { env: cloudEnvId },
    data: Object.assign({ action: action }, data || {})
  }).then(function (res) {
    const result = res.result || {};
    if (!result.ok) throw new Error(result.error || "服务暂时不可用");
    return result.data;
  });
}

module.exports = { call: call };
