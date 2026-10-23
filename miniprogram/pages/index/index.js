const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const auth = require("../../services/auth");
const { taskView } = require("../../utils/beauty-view");
Page(sharePage("index", {
  data: {
    loggedIn: false,
    nickname: "游客",
    balance: null,
    featured: [],
    recent: null,
    error: "",
  },
  onLoad(o) {
    auth.captureInvite(o.invite);
    this.loadCatalog();
    const ready = getApp().globalData.sessionReady;
    if (ready) ready.then(() => { if (this.visible) this.onShow(); });
  },
  onShow() {
    this.visible = true;
    if (this.getTabBar && this.getTabBar())
      this.getTabBar().setData({ selected: 0 });
    const loggedIn = beauty.loggedIn();
    const user = loggedIn ? auth.currentUser() : null;
    this.setData({
      loggedIn,
      nickname: loggedIn ? (user && user.nickname) || "小美" : "游客",
    });
    const owner = user && (user.openid || user._id);
    if (owner !== this.owner || !loggedIn) {
      this.owner = owner;
      this.loadRevision = (this.loadRevision || 0) + 1;
      this.pendingHome = null;
      this.setData({balance:null,recent:null,error:'',taskError:''});
    }
    if (!loggedIn) return;
    if (this.pendingHome) return this.pendingHome;
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    const sessionRevision = auth.getSessionRevision ? auth.getSessionRevision() : undefined;
    const current = () => {
      const latest = auth.currentUser();
      return revision === this.loadRevision && beauty.loggedIn() && latest && (latest.openid || latest._id) === owner;
    };
    this.setData({error:'',taskError:''});
    const pending = Promise.all([
      beauty.call('account').then(a => {
        if (!current()) return;
        let nickname = a.user.nickname;
        if (auth.updateNickname && !auth.updateNickname(nickname,owner,sessionRevision)) nickname = auth.currentUser().nickname || nickname;
        this.setData({nickname,balance:a.wallet.available});
      }).catch(e => {if (current()) this.setData({balance:null,error:e.message});}),
      beauty.call('listTasks').then(t => {
        if (current()) this.setData({recent:(t.items || []).filter(x => ['queued','processing','image_ready'].includes(x.status)).map(taskView)[0] || null});
      }).catch(e => {if (current()) this.setData({taskError:e.message});}),
    ]).finally(() => {if (this.pendingHome === pending) this.pendingHome = null;});
    this.pendingHome = pending;
    return pending;
  },
  onHide() {
    this.visible = false;
    this.loadRevision = (this.loadRevision || 0) + 1;
    this.pendingHome = null;
  },
  onUnload() { this.visible = false; this.loadRevision = (this.loadRevision || 0) + 1; },
  async loadCatalog() {
    const r = await beauty.catalog();
    this.setData({ featured: r.items.slice(0, 4), catalogNote: r.error });
  },
  login() {
    beauty.ensureLogin();
  },
  upload() {
    beauty.openFlow("");
  },
  start(e) {
    beauty.openFlow(e.currentTarget.dataset.type);
  },
  inspire(e) {
    wx.setStorageSync(
      "beautyCategory",
      e.currentTarget.dataset.type || "makeup",
    );
    wx.switchTab({ url: "/pages/templates/templates" });
  },
  openTemplate(e) {
    beauty.openTemplate(e.detail.id);
  },
  openRecent() {
    if (this.data.recent)
      wx.navigateTo({ url: "/pages/task/task?id=" + this.data.recent.id });
  },
  points() {
    if (beauty.ensureLogin())
      wx.navigateTo({ url: "/pages/center/center?view=points" });
  },
  retry() {
    this.setData({ error: "" });
    this.loadCatalog();
    return this.onShow();
  },
  async favorite(e) {
    if (!beauty.ensureLogin()) return;
    try {
      await beauty.call("favorites", { id: e.detail.id });
      wx.showToast({ title: "收藏已更新", icon: "none" });
    } catch (err) {
      beauty.showError(err);
    }
  },
}, wx));
