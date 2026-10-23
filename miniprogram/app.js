const { cloudEnvId } = require("./utils/config");
const authService = require("./services/auth");

App({
  globalData: { sessionReady: null },
  onLaunch(options = {}) {
    authService.captureInvite(options.query && options.query.invite);
    if (!wx.cloud || (wx.getLaunchOptionsSync && wx.getLaunchOptionsSync().scene === 1154)) {
      this.globalData.sessionReady = Promise.resolve({ authenticated: false, user: null });
      return;
    }
    wx.cloud.init({
      env: cloudEnvId,
      traceUser: true
    });
    this.globalData.sessionReady = authService.restoreSession();
  },
  onShow(options = {}) {
    authService.captureInvite(options.query && options.query.invite);
  },
});
