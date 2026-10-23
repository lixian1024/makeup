const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const auth = require("../../services/auth");
const {pointPurchaseMethods} = require("../../services/point-purchase");
const ORDER_STATUS = {created:"待支付", paying:"待确认", paid:"已到账", closed:"已关闭"};
const { dateText } = require("../../utils/beauty-view");
const TITLES = {
  profile: "个人资料",
  points: "积分明细",
  orders: "我的订单",
  favorites: "我的收藏",
  feedback: "意见反馈",
  invite: "分享邀请",
  privacy: "数据与隐私",
};
Page(sharePage("center", {
  data: {
    view: "profile",
    loading: true,
    refreshing: false,
    error: "",
    profile: { nickname:"小美",gender: "女", heightCm: "", weightKg: "", preferences: [] },
    prefs: [
      "韩系",
      "自然",
      "法式",
      "复古",
      "甜美",
      "清冷",
      "日常通勤",
      "快速出门",
    ],
    prefItems: [],
    wallet: null,
    selectedPack: null,
    purchaseLoading: false,
    walletLoading: false,
    ledgerLoading: false,
    ledgerError: '',
    paying: false,
    paymentNotice: "",
    pendingOrderNo: "",
    hasPendingPayment: false,
    ledger: [],
    orders: [],
    favorites: [],
    settings: {
      paymentEnabled: false,
      paymentMessage: "正在读取积分购买配置",
      packs: [],
    },
    message: "",
    category: "生成效果",
    categories: ["生成效果", "产品功能", "模板内容", "其他建议"],
    saved: false,
    invite: { enabled: false, message: "正在读取邀请规则" },
  },
  onLoad(o) {
    const view = TITLES[o.view] ? o.view : "profile";
    this.taskId = o.taskId || "";
    this.setData({ view, taskId: this.taskId,
      ...(['privacy','feedback'].includes(view) ? {loading:false} : {}),
      ...(view === 'points' ? {loading:false,walletLoading:true,ledgerLoading:true,purchaseLoading:true} : {}),
    });
    wx.setNavigationBarTitle({ title: TITLES[view] });
  },
  onShow() {
    if (this.data.view !== "privacy" && !beauty.ensureLogin()) {
      this.loadRevision = (this.loadRevision || 0) + 1;
      this.pointsRevision = (this.pointsRevision || 0) + 1;
      this.readyOwner = undefined;
      this.clearPrivateData();
      return;
    }
    return this.load();
  },
  async load() {
    this.loaded = true;
    if (this.data.view === 'points') {
      this.setData({loading:false,error:''});
      return this.loadPoints();
    }
    const v = this.data.view;
    if (['privacy','feedback'].includes(v)) {
      this.setData({loading:false,refreshing:false,error:''});
      return;
    }
    const user = auth.currentUser(), owner = user && (user.openid || user._id);
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    const editRevision = this.profileEditRevision || 0;
    const current = () => {
      const latest = auth.currentUser();
      return revision === this.loadRevision && (!beauty.loggedIn || beauty.loggedIn()) && latest && (latest.openid || latest._id) === owner;
    };
    const ready = this.readyOwner === owner;
    if (!ready) this.clearPrivateData();
    this.setData({ loading: !ready, refreshing: ready, error: "" });
    try {
      if (v === "profile") {
        const a = await beauty.call("account");
        if (!current()) return;
        if (editRevision === (this.profileEditRevision || 0))
          this.setData({ profile: { ...this.data.profile, ...a.profile,nickname:a.user?.nickname || a.profile?.nickname || '小美' } });
        this.syncPrefs();
      }
      if (v === "orders") {
        const r = await beauty.call("orders");
        if (!current()) return;
        this.setData({
          orders: r.items.map((x) => ({
            ...x,
            timeText: dateText(x.createdAt),
            amountText: ((x.amountFen || 0) / 100).toFixed(2),
            statusText: ORDER_STATUS[x.status] || "处理中",
          })),
        });
      }
      if (v === "favorites") {
        const r = await beauty.call("favorites");
        if (!current()) return;
        this.setData({
          favorites: r.items.map((t) => ({ ...t, favorited: true })),
        });
      }
      if (v === "invite") {
        const invite = await beauty.call("invite");
        if (current()) this.setData({invite});
      }
      if (current()) this.readyOwner = owner;
    } catch (e) {
      if (current()) this.setData({ error: e.message });
    } finally {
      if (current()) this.setData({ loading: false,refreshing:false });
    }
  },
  clearPrivateData() {
    this.setData({orders:[],favorites:[],wallet:null,ledger:[],saved:false,
      profile:{nickname:'小美',gender:'女',heightCm:'',weightKg:'',preferences:[]},prefItems:[],
      invite:{enabled:false,message:'正在读取邀请规则'},loading:true,refreshing:false,error:''});
  },
  onUnload() {
    this.loadRevision = (this.loadRevision || 0) + 1;
    this.pointsRevision = (this.pointsRevision || 0) + 1;
  },
  async loadPoints() {
    const revision = this.pointsRevision = (this.pointsRevision || 0) + 1;
    const user = auth.currentUser(), owner = user && (user.openid || user._id);
    if (this.pointsOwner !== undefined && this.pointsOwner !== owner)
      this.setData({wallet:null,ledger:[],selectedPack:null,paymentNotice:'',pendingOrderNo:'',hasPendingPayment:false});
    this.pointsOwner = owner;
    const current = () => {
      const latest = auth.currentUser();
      return revision === this.pointsRevision && (!beauty.loggedIn || beauty.loggedIn()) && latest && (latest.openid || latest._id) === owner;
    };
    const pending = this.pendingPayment();
    this.setData({walletLoading:true,ledgerLoading:true,purchaseLoading:true,ledgerError:'',pendingOrderNo:pending.orderNo || '',hasPendingPayment:Boolean(pending.requestId)});
    await Promise.all([
      beauty.call('account').then(a => {
        if (current()) this.setData({wallet:a.wallet});
      }).catch(e => {if (current()) this.setData({wallet:null,error:e.message});})
        .finally(() => {if (current()) this.setData({walletLoading:false});}),
      beauty.call('ledger').then(l => {
        if (current()) this.setData({ledger:l.items.map(x => ({...x,timeText:dateText(x.createdAt)}))});
      }).catch(e => {if (current()) this.setData({ledgerError:e.message});})
        .finally(() => {if (current()) this.setData({ledgerLoading:false});}),
      beauty.call('pointSettings').then(settings => {
        if (!current()) return;
        const packs = (settings.packs || []).map(pack => ({...pack,
          amountLabel: typeof pack.amountText === 'string' ? pack.amountText.replace(/\.00$/, '')
            : Number.isSafeInteger(pack.amountFen) ? (pack.amountFen / 100).toFixed(2).replace(/\.00$/, '') : '—',
        }));
        const selectedPack = packs.find(pack => pack.id === pending.packId)
          || packs.find(pack => pack.id === this.data.selectedPack?.id) || packs[0] || null;
        this.setData({settings:{...settings,packs},selectedPack});
      }).catch(() => {
        if (current()) this.setData({settings:{paymentEnabled:false,packs:[],paymentMessage:'积分购买暂不可用，请稍后重试。'},selectedPack:null});
      }).finally(() => {if (current()) this.setData({purchaseLoading:false});}),
    ]);
  },
  ...pointPurchaseMethods(beauty, auth, wx),
  selectPack(e) {
    if (this.data.paying || this.data.purchaseLoading) return;
    const selectedPack = this.data.settings.packs.find(pack => pack.id === e.currentTarget.dataset.id);
    if (selectedPack) this.setData({selectedPack});
  },
  buySelectedPack() {
    if (this.data.purchaseLoading || !this.data.selectedPack) return;
    return this.buyPoints({currentTarget:{dataset:{id:this.data.selectedPack.id}}});
  },
  syncPrefs() {
    this.setData({
      prefItems: this.data.prefs.map((label) => ({
        label,
        selected: this.data.profile.preferences.includes(label),
      })),
    });
  },
  input(e) {
    this.profileEditRevision = (this.profileEditRevision || 0) + 1;
    this.setData({
      ["profile." + e.currentTarget.dataset.key]: e.detail.value,
      saved: false,
    });
  },
  gender(e) {
    this.profileEditRevision = (this.profileEditRevision || 0) + 1;
    this.setData({
      "profile.gender": e.currentTarget.dataset.value,
      saved: false,
    });
  },
  pref(e) {
    this.profileEditRevision = (this.profileEditRevision || 0) + 1;
    const label = e.currentTarget.dataset.value;
    const p = this.data.profile.preferences;
    this.setData({
      "profile.preferences": p.includes(label)
        ? p.filter((x) => x !== label)
        : [...p, label],
      saved: false,
    });
    this.syncPrefs();
  },
  async saveProfile() {
    if (this.saving) return;
    this.saving = true;
    this.profileEditRevision = (this.profileEditRevision || 0) + 1;
    const user=auth.currentUser(),owner=user && (user.openid || user._id);
    try {
      const r = await beauty.call("updateProfile", {
        profile: this.data.profile,
      });
      const current=auth.currentUser();
      if(!owner || !current || (current.openid || current._id) !== owner) return;
      if(auth.updateNickname) auth.updateNickname(r.user?.nickname || r.profile.nickname,owner);
      this.setData({ profile: r.profile, saved: true });
      wx.showToast({ title: "已保存" });
    } catch (e) {
      beauty.showError(e);
    } finally {
      this.saving = false;
    }
  },
  text(e) {
    this.setData({ message: e.detail.value, saved: false });
  },
  category(e) {
    this.setData({ category: this.data.categories[Number(e.detail.value)] });
  },
  async feedback() {
    if (this.saving || !this.data.message.trim()) return;
    this.saving = true;
    try {
      await beauty.call("feedback", {
        message: this.data.message,
        category: this.data.category,
        taskId: this.taskId,
      });
      this.setData({ saved: true, message: "" });
      wx.showToast({ title: "反馈已收到" });
    } catch (e) {
      beauty.showError(e);
    } finally {
      this.saving = false;
    }
  },
  openTemplate(e) {
    beauty.openTemplate(e.detail.id);
  },
  async favorite(e) {
    try {
      await beauty.call("favorites", { id: e.detail.id });
      this.load();
    } catch (err) {
      beauty.showError(err);
    }
  },
  legal(e) {
    wx.navigateTo({
      url: "/pages/legal/legal?type=" + e.currentTarget.dataset.type,
    });
  },
  clearPhoto() {
    wx.removeStorageSync("beautyPhotoPath");
    wx.removeStorageSync("localPhotoPath");
    wx.showToast({ title: "已清除照片引用", icon: "none" });
  },
  tasks() {
    wx.switchTab({ url: "/pages/tasks/tasks" });
  },
}, wx));
