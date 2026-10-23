const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const { TYPES } = require("../../utils/beauty-view");
Page(sharePage("template", {
  data: { item: null, error: "", loading: true, favorited: false },
  async onLoad(o) {
    this.id = o.id;
    try {
      const t = await beauty.getTemplate(o.id);
      const kind = TYPES.find((x) => x.key === t.type);
      this.setData({ item: t, typeLabel: kind && kind.label, loading: false });
      if (beauty.loggedIn() && !t.sample) {
        try {
          const f = await beauty.call("favorites");
          this.setData({ favorited: f.ids.includes(t.id) });
        } catch (_) { /* Favorites must not hide a usable template. */ }
      }
    } catch (e) {
      this.setData({ error: e.message, loading: false });
    }
  },
  start() {
    if (!this.data.item || this.data.item.sample) return;
    if (beauty.ensureLogin()) beauty.openFlow(this.data.item.type, this.id);
  },
  async favorite() {
    if (!beauty.ensureLogin()) return;
    try {
      const r = await beauty.call("favorites", { id: this.id });
      this.setData({ favorited: r.ids.includes(this.id) });
    } catch (e) {
      beauty.showError(e);
    }
  },
  async preview() {
    try {await beauty.previewTemplate(this.data.item);}
    catch (error) {beauty.showError(error);}
  },
}, wx));
