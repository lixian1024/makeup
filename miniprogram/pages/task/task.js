const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const { taskView, reportSections } = require("../../utils/beauty-view");
Page(sharePage("task", {
  data: {
    task: null,
    error: "",
    loading: true,
    sections: [],
    reportTab: 0,
    openStep: 0,
    before: "",
    showBefore: false,
  },
  onLoad(o) {
    this.id = o.id;
    const initial = beauty.initialTask && beauty.initialTask(this.id);
    if (initial) this.renderTask(initial);
    const before = wx.getStorageSync("beautyBefore:" + this.id);
    if (before)
      wx.getImageInfo({
        src: before,
        success: () => this.setData({ before }),
        fail: () => wx.removeStorageSync("beautyBefore:" + this.id),
      });
    if (!this.id) this.setData({ error: "任务不存在", loading: false });
  },
  onShow() {
    this.visible = true;
    if (this.id && beauty.ensureLogin()) {
      if (this.data.task?.status === "queued") this.startOperation("runTask");
      this.load();
    }
  },
  onHide() {
    this.visible = false;
    clearTimeout(this.timer);
  },
  onUnload() {
    this.visible = false;
    clearTimeout(this.timer);
  },
  renderTask(raw) {
    const task = taskView(raw);
    const current = this.data.task;
    if (current && current.id === task.id && Number.isInteger(current.revision) && Number.isInteger(task.revision) && task.revision < current.revision)
      return current;
    // Old deployments may lack revisions. Never hide an already published image
    // behind an earlier processing snapshot.
    if (current && current.hasImage && !task.hasImage && ["queued", "processing"].includes(task.status)) return current;
    // An older in-flight read must not replace a terminal generation response.
    if (this.data.task && !this.data.task.active && task.active)
      return this.data.task;
    this.setData({task, sections: task.type === "diagnosis" && task.result ? reportSections(task.result) : [],
      loading: false, error: ""});
    return task;
  },
  startOperation(action) {
    const flag = action === "runTask" ? "running" : "tutorialRunning";
    if (this[flag] || (action === "runTutorial" && this.tutorialRequested)) return;
    this[flag] = true;
    if (action === "runTutorial") this.tutorialRequested = true;
    const request = action === "runTask" && beauty.runTask ? beauty.runTask(this.id) : beauty.call(action, {id:this.id});
    request.then(raw => {
      if (!this.visible) return;
      const task = this.renderTask(raw);
      clearTimeout(this.timer);
      if (task.status === "image_ready" && task.tutorial?.status === "queued") this.startOperation("runTutorial");
      if (task.active) this.timer = setTimeout(() => this.load(), 2000);
      else if (task.status === "completed") this.recordTiming({tutorialCompletedAt:Date.now()});
    }).catch(() => {
      if (this.visible) this.setData({error:"连接暂时中断，正在查询任务进度。"});
    }).finally(() => {this[flag] = false;});
  },
  recordTiming(fields) {
    const key = "beautyTiming:" + this.id;
    const previous = wx.getStorageSync(key) || {};
    wx.setStorageSync(key, {...previous, ...fields});
  },
  imageLoaded() {
    if (this.data.showBefore || !this.data.task?.hasImage) return;
    const previous = wx.getStorageSync("beautyTiming:" + this.id) || {};
    if (previous.imageLoadedAt) return;
    const now = Date.now(), started = wx.getStorageSync("beautyStarted:" + this.id);
    this.recordTiming({imageLoadedAt:now, startedAt:started || null, imageVisibleMs:started ? now - started : null});
  },
  async load() {
    if (this.loadingTask || !this.id || !this.visible) return;
    this.loadingTask = true;
    clearTimeout(this.timer);
    let delay = 4000;
    let again = false;
    try {
      const raw = await beauty.call("getTask", { id: this.id });
      if (!this.visible) return;
      this.pollFailures = 0;
      const task = this.renderTask(raw);
      if (task.status === "queued" && !this.running) {
        this.startOperation("runTask");
      }
      if (task.status === "image_ready" && task.tutorial?.status === "queued") this.startOperation("runTutorial");
      again = task.active;
    } catch (e) {
      if (!this.visible) return;
      this.pollFailures = (this.pollFailures || 0) + 1;
      delay = Math.min(30000, 2000 * Math.pow(2, Math.min(this.pollFailures - 1, 4)));
      again = !this.data.task || this.data.task.active;
      this.setData({ error: e.message + (again ? "，正在自动重连" : ""), loading: false });
    } finally {
      this.loadingTask = false;
      if (again && this.visible)
        this.timer = setTimeout(() => this.load(), delay);
    }
  },
  compare(e) {
    this.setData({ showBefore: e.currentTarget.dataset.mode === "before" });
  },
  tab(e) {
    this.setData({ reportTab: Number(e.currentTarget.dataset.index) });
  },
  step(e) {
    const i = Number(e.currentTarget.dataset.index);
    this.setData({ openStep: this.data.openStep === i ? -1 : i });
  },
  async cancel() {
    try {
      await beauty.call("cancelTask", { id: this.id });
      this.load();
    } catch (e) {
      beauty.showError(e);
    }
  },
  home() {
    wx.switchTab({ url: "/pages/index/index" });
  },
  async delete() {
    wx.showModal({
      title: "删除任务结果",
      content: "删除后不能恢复，已消耗的积分不会返还。",
      success: async (r) => {
        if (!r.confirm) return;
        try {
          await beauty.call("deleteTask", { id: this.id });
          wx.removeStorageSync("beautyBefore:" + this.id);
          wx.switchTab({ url: "/pages/tasks/tasks" });
        } catch (e) {
          beauty.showError(e);
        }
      },
    });
  },
  feedback() {
    wx.navigateTo({
      url: "/pages/center/center?view=feedback&taskId=" + this.id,
    });
  },
  async save() {
    const t = this.data.task;
    if (!t || !t.result) return;
    if (t.type === "problem" && !t.result.imageUrl) return;
    try {
      const section = t.type === "diagnosis" ? this.data.sections[this.data.reportTab] : null;
      const imageUrl = section ? section.imageUrl : t.result.imageUrl;
      if (imageUrl) {
        wx.showLoading({ title: "准备保存" });
        const f = await new Promise((resolve, reject) => wx.downloadFile({ url: imageUrl, success: resolve, fail: reject }));
        if (f.statusCode !== 200) throw new Error("图片下载失败");
        await new Promise((resolve, reject) => wx.saveImageToPhotosAlbum({ filePath: f.tempFilePath, success: resolve, fail: reject }));
        wx.showToast({ title: "已保存" });
      } else {
        const text = JSON.stringify(section || t.result, null, 2);
        await wx.setClipboardData({ data: text });
        wx.showToast({ title: "报告已复制", icon: "none" });
      }
    } catch (e) {
      beauty.showError(
        new Error(
          /auth deny|authorize|permission/i.test(e.errMsg || "")
            ? "相册授权未开启，请在小程序设置中允许保存"
            : e.message || "未能保存，请重试",
        ),
      );
    } finally {
      wx.hideLoading();
    }
  },
  preview() {
    const task = this.data.task;
    if (task?.type === "diagnosis") {
      const current = this.data.sections[this.data.reportTab]?.imageUrl;
      const urls = this.data.sections.map(section => section.imageUrl).filter(Boolean);
      if (current) wx.previewImage({ current, urls });
      return;
    }
    const url = this.data.showBefore ? this.data.before : task?.result?.imageUrl;
    if (url) wx.previewImage({ current: url, urls: [url] });
  },
}, wx));
