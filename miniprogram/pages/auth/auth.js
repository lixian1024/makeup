const { sharePage } = require("../../utils/share");
const auth = require("../../services/auth");
Page(sharePage("auth", {
  data: { agreed: false, busy: false, error: "", statusBarHeight:44 },
  onLoad() {
    if(wx.getWindowInfo) this.setData({statusBarHeight:wx.getWindowInfo().statusBarHeight || 20});
  },
  toggleAgree() {
    this.setData({ agreed: !this.data.agreed });
  },
  async onPhoneNumber(e) {
    if (!this.data.agreed || this.data.busy) return;
    if (!e.detail || !e.detail.code || e.detail.errMsg !== 'getPhoneNumber:ok') {
      const denied=/deny|cancel/i.test(e.detail && e.detail.errMsg || '');
      this.setData({error:denied ? '你已取消手机号授权，可重新登录或先逛逛。' : '未获取到微信手机号授权，请更新微信后重试。'});
      return;
    }
    this.setData({ busy: true, error: "" });
    try {
      const user = await auth.login(e.detail.code);
      if (!user) return;
      this.finish();
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  finish() {
    wx.removeStorageSync("beautyReturnRoute");
    const p = getCurrentPages();
    if (p.length > 1) wx.navigateBack();
    else wx.switchTab({ url: "/pages/index/index" });
  },
  browse() {
    auth.browseAsGuest();
    wx.removeStorageSync("beautyReturnRoute");
    wx.switchTab({ url: "/pages/index/index" });
  },
  openLegal(e) {
    wx.navigateTo({
      url: "/pages/legal/legal?type=" + e.currentTarget.dataset.type,
    });
  },
}, wx));
