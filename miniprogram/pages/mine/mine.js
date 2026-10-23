const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const auth = require("../../services/auth");
const MENU = [
  {
    key: "profile",
    label: "个人资料",
    en: "Profile",
    icon: "user",
    desc: "身高、体重与妆造偏好",
  },
  { key: "orders", label: "我的订单", en: "Orders", icon: "order" },
  { key: "favorites", label: "我的收藏", en: "Favorites", icon: "heart" },
  { key: "feedback", label: "意见反馈", en: "Feedback", icon: "feedback" },
  { key: "invite", label: "分享邀请", en: "Invite", icon: "share" },
  { key: "privacy", label: "数据与隐私", en: "Privacy", icon: "shield" },
];
Page(sharePage("mine", {
  data: {
    loggedIn: false,
    nickname: "游客",
    balance: null,
    pointsLoading: false,
    menuGroups: [
      { key: "account", label: "个人与账户", items: MENU.filter(item => ["profile", "orders"].includes(item.key)) },
      { key: "collection", label: "收藏与邀请", items: MENU.filter(item => ["favorites", "invite"].includes(item.key)) },
      { key: "service", label: "服务与隐私", items: MENU.filter(item => ["feedback", "privacy"].includes(item.key)) },
    ],
    error: "",
  },
  onShow() {
    if (this.getTabBar && this.getTabBar())
      this.getTabBar().setData({ selected: 3 });
    const loggedIn = beauty.loggedIn();
    const user = loggedIn ? auth.currentUser() : null;
    this.setData({
      loggedIn,
      nickname: loggedIn ? (user && user.nickname) || "小美" : "游客",
    });
    if (loggedIn) return this.load();
    this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({balance:null,pointsLoading:false,error:''});
  },
  async load() {
    if (!beauty.loggedIn()) return;
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    const user=auth.currentUser(),owner=user && (user.openid || user._id);
    const sessionRevision=auth.getSessionRevision ? auth.getSessionRevision() : undefined;
    const current = () => {
      const latest=auth.currentUser();
      return revision === this.loadRevision && beauty.loggedIn() && latest && (latest.openid || latest._id) === owner;
    };
    this.setData({pointsLoading:true});
    try {
      const a = await beauty.call('account');
      if (current()) {
        let nickname=a.user.nickname;
        if(auth.updateNickname && !auth.updateNickname(nickname,owner,sessionRevision)) nickname=auth.currentUser().nickname || nickname;
        this.setData({nickname,balance:a.wallet.available,error:''});
      }
    } catch (e) {
      if (current()) this.setData({balance:null,error:e.message});
    } finally {
      if (current()) this.setData({pointsLoading:false});
    }
  },
  open(e) {
    const key = e.currentTarget.dataset.key;
    if (key !== "privacy" && !beauty.ensureLogin()) return;
    wx.navigateTo({ url: "/pages/center/center?view=" + key });
  },
  login() {
    beauty.ensureLogin();
  },
  logout() {
    require("../../services/auth").logout();
    this.setData({ nickname: "游客", balance: null, error: "" });
    this.onShow();
  },
}, wx));
