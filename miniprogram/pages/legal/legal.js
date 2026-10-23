const { sharePage } = require("../../utils/share");
Page(sharePage("legal", {
  data: { type: "privacy", title: "隐私政策", date: "2026年10月21日" },
  onLoad(options) { const type = options.type === "terms" ? "terms" : "privacy"; this.setData({ type, title: type === "terms" ? "服务条款" : "隐私政策" }); }
}, wx));
