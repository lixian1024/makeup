const ITEMS = [
  { pagePath: "/pages/index/index", text: "首页", icon: "home" },
  { pagePath: "/pages/templates/templates", text: "灵感", icon: "leaf" },
  { pagePath: "/pages/tasks/tasks", text: "任务", icon: "task" },
  { pagePath: "/pages/mine/mine", text: "我的", icon: "user" },
];
Component({
  data: { selected: 0, items: ITEMS },
  lifetimes: {
    attached() {
      this.syncSelected();
    },
  },
  pageLifetimes: {
    show() {
      this.syncSelected();
    },
  },
  methods: {
    syncSelected() {
      const p = getCurrentPages();
      const i = ITEMS.findIndex(
        (x) => p.length && x.pagePath === "/" + p[p.length - 1].route,
      );
      if (i >= 0) this.setData({ selected: i });
    },
    switchTab(e) {
      const item = ITEMS[Number(e.currentTarget.dataset.index)];
      if (item) wx.switchTab({ url: item.pagePath });
    },
  },
});
