const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const { TYPES, filterTasks, taskView } = require("../../utils/beauty-view");
Page(sharePage("tasks", {
  data: {
    all: [],
    items: [],
    loading: true,
    error: "",
    loggedIn: false,
    status: "all",
    type: "all",
    types: [{ key: "all", label: "全部类型" }, ...TYPES],
    statuses: [
      { key: "all", label: "全部" },
      { key: "active", label: "进行中" },
      { key: "completed", label: "已完成" },
      { key: "failed", label: "失败" },
    ],
  },
  onShow() {
    this.visible = true;
    if (this.getTabBar && this.getTabBar())
      this.getTabBar().setData({ selected: 2 });
    this.setData({ loggedIn: beauty.loggedIn() });
    this.load();
  },
  onHide() {
    this.visible = false;
    clearTimeout(this.timer);
  },
  onUnload() {
    this.visible = false;
    clearTimeout(this.timer);
  },
  async load() {
    if (!beauty.loggedIn()) {
      this.setData({ loading: false, all: [], items: [], error: "" });
      return;
    }
    if (this.loadingTasks || !this.visible) return;
    this.loadingTasks = true;
    clearTimeout(this.timer);
    let again = false, delay = 5000;
    try {
      const r = await beauty.call("listTasks");
      if (!this.visible || !beauty.loggedIn()) return;
      this.pollFailures = 0;
      this.setData({ all: r.items, error: "", loading: false });
      this.filter();
      again = r.items.some((t) => ["queued", "processing", "image_ready"].includes(t.status));
    } catch (e) {
      if (!this.visible || !beauty.loggedIn()) return;
      this.pollFailures = (this.pollFailures || 0) + 1;
      delay = Math.min(30000, 2000 * Math.pow(2, Math.min(this.pollFailures - 1, 4)));
      again = true;
      this.setData({ error: e.message + "，正在自动重连", loading: false });
    } finally {
      this.loadingTasks = false;
      if (again && this.visible && beauty.loggedIn())
        this.timer = setTimeout(() => this.load(), delay);
    }
  },
  filter() {
    this.setData({
      items: filterTasks(this.data.all, this.data).map(taskView),
    });
  },
  status(e) {
    this.setData({ status: e.currentTarget.dataset.key });
    this.filter();
  },
  type(e) {
    this.setData({ type: e.currentTarget.dataset.key });
    this.filter();
  },
  open(e) {
    wx.navigateTo({ url: "/pages/task/task?id=" + e.currentTarget.dataset.id });
  },
  login() {
    beauty.ensureLogin();
  },
  home() {
    wx.switchTab({ url: "/pages/index/index" });
  },
}, wx));
