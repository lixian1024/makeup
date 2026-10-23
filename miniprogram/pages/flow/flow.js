const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const auth = require("../../services/auth");
const { TYPES } = require("../../utils/beauty-view");
const OUTPUTS = {
  diagnosis: [
    "4张图片报告：面部、五官、发型与色彩",
    "原照裁切、轮廓与三庭五眼参考线",
    "韩式个人色彩倾向与色板",
  ],
  hair: ["1张发型效果图", "简单做发型步骤与工具"],
  makeup: ["1张妆后效果图", "分步骤化妆教程"],
  portrait: ["1张对应风格的单人写真", "AI生成标识"],
  problem: ["1张妆后点评图片报告，可放大与保存", "妆容优点与优先改进建议"],
};
Page(sharePage("flow", {
  data: {
    types: TYPES,
    type: "",
    template: null,
    photo: "",
    stage: "select",
    consented: false,
    busy: false,
    error: "",
    check: null,
    balance: null,
    outputs: [],
  },
  async onLoad(o) {
    this.requestId =
      "v3-" + Date.now() + "-" + Math.random().toString(16).slice(2);
    let photo = wx.getStorageSync("beautyPhotoPath") || "";
    this.setData({ photo });
    if (photo)
      wx.getImageInfo({
        src: photo,
        fail: () => {
          wx.removeStorageSync("beautyPhotoPath");
          this.setData({
            photo: "",
            check: null,
            stage: this.data.type ? "photo" : "select",
          });
        },
      });
    if (o.type) {
      const type = TYPES.some((x) => x.key === o.type) ? o.type : "";
      this.setType(type);
      if (o.templateId)
        try {
          const template = await beauty.getTemplate(o.templateId);
          if (template.sample) throw new Error("该模板仍待审核上架，暂不能生成报告");
          if (template.type !== type) throw new Error("模板与任务类型不符");
          this.setData({ template });
        } catch (e) {
          this.setData({ error: e.message });
        }
    }
  },
  onShow() {
    this.refreshBalance();
  },
  refreshBalance() {
    if (beauty.loggedIn())
      beauty
        .call("account")
        .then((a) => this.setData({ balance: a.wallet.available }))
        .catch((e) => this.setData({ error: e.message }));
  },
  setType(type) {
    const kind = TYPES.find((t) => t.key === type);
    this.setData({
      type,
      typeLabel: kind ? kind.label : "",
      outputs: OUTPUTS[type] || [],
      stage: type ? "photo" : "select",
      check: null,
      error: "",
    });
    if (kind) wx.setNavigationBarTitle({ title: kind.label });
  },
  select(e) {
    const type = e.currentTarget.dataset.type;
    if (["hair", "makeup", "portrait"].includes(type)) {
      this.inspire(type);
      return;
    }
    this.setType(type);
  },
  inspire(type) {
    wx.setStorageSync(
      "beautyCategory",
      typeof type === "string" ? type : this.data.type,
    );
    wx.switchTab({ url: "/pages/templates/templates" });
  },
  consent() {
    if (this.data.busy) return;
    this.setData({ consented: !this.data.consented });
  },
  choosePhoto() {
    if (this.data.busy) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: ["album", "camera"],
      sizeType: ["compressed"],
      success: (r) => {
        const f = r.tempFiles && r.tempFiles[0];
        if (!f) return;
        if (f.size > 10 * 1024 * 1024) {
          this.setData({ error: "请使用 10MB 以内的照片" });
          return;
        }
        wx.setStorageSync("beautyPhotoPath", f.tempFilePath);
        this.setData({
          photo: f.tempFilePath,
          check: null,
          error: "",
          stage: this.data.type ? "photo" : "select",
        });
      },
      fail: (e) => {
        if (!/cancel/i.test(e.errMsg || ""))
          this.setData({ error: "无法读取照片，请重试" });
      },
    });
  },
  async checkPhoto() {
    if (!beauty.ensureLogin() || this.data.busy) return;
    const d = { ...this.data };
    if (!d.photo) return this.setData({ error: "请先选择本人照片" });
    if (!d.consented) return this.setData({ error: "请先确认照片用途与授权" });
    if (["hair", "makeup", "portrait"].includes(d.type) && !d.template)
      return this.inspire(d.type);
    this.setData({ busy: true, error: "", check: null });
    let fileID = "";
    let checked = false;
    try {
      const u = auth.currentUser();
      const owner = u && (u.openid || u._id);
      if (!owner) throw new Error("登录状态已失效，请重新登录");
      // Balance does not depend on the uploaded image or its validation result.
      const balance = beauty.call("account").then(a => ({account:a}), error => ({error}));
      const info = await wx.getImageInfo({ src: d.photo });
      const ext =
        info.type === "png" ? "png" : info.type === "webp" ? "webp" : "jpg";
      const uploaded = await wx.cloud.uploadFile({
        cloudPath:
          "beauty-inputs/" +
          owner +
          "/" +
          this.requestId +
          "-" +
          Date.now() +
          "." +
          ext,
        filePath: d.photo,
        config: { env: beauty.cloudEnvId },
      });
      fileID = uploaded.fileID;
      const check = await beauty.call("checkPhoto", {
        fileID,
        type: d.type,
        templateId: d.template && d.template.id,
        mode: d.type === "problem" ? "after" : "",
        consented: true,
      });
      if (!check.passed) throw new Error(check.message);
      checked = true;
      this.setData({ check, stage: "confirm" });
      const refreshed = await balance;
      if (refreshed.error) throw refreshed.error;
      this.setData({ balance: refreshed.account.wallet.available });
    } catch (e) {
      if (fileID && !checked)
        wx.cloud.deleteFile({ fileList: [fileID] }).catch(() => {});
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  async submit() {
    if (!beauty.ensureLogin() || this.data.busy || !this.data.check) return;
    this.setData({ busy: true, error: "" });
    const startedAt = Date.now();
    try {
      const task = await beauty.call("createTask", {
        checkId: this.data.check.id,
        requestId: this.requestId,
        expectedCost: this.data.check.cost,
      });
      wx.setStorageSync("beautyBefore:" + task.id, this.data.photo);
      wx.setStorageSync("beautyStarted:" + task.id, startedAt);
      if (task.status === "queued" && beauty.beginTask) beauty.beginTask(task);
      wx.redirectTo({ url: "/pages/task/task?id=" + task.id });
    } catch (e) {
      this.setData({ error: e.message });
      if (/变更|变化|过期/.test(e.message))
        this.setData({ check: null, stage: "photo" });
    } finally {
      this.setData({ busy: false });
    }
  },
  backPhoto() {
    if (this.data.busy) return;
    this.setData({ stage: "photo", check: null, error: "" });
  },
  profile() {
    wx.navigateTo({ url: "/pages/center/center?view=profile" });
  },
  privacy() {
    wx.navigateTo({ url: "/pages/center/center?view=privacy" });
  },
}, wx));
