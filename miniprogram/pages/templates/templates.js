const { sharePage } = require("../../utils/share");
const beauty = require("../../services/beauty");
const auth = require("../../services/auth");
function favoriteOwner() {
  const user = beauty.loggedIn() && auth.currentUser();
  return user && (user.openid || user._id);
}
const { filterTemplates } = require("../../utils/beauty-view");
Page(sharePage("templates", {
  data: {
    type: "makeup",
    search: "",
    category: "全部",
    categories: ["全部"],
    items: [],
    all: [],
    note: "",
    loading: true,
    favoriteIds: [],
    types: [
      { key: "hair", label: "发型", en: "Hair" },
      { key: "makeup", label: "妆容", en: "Makeup" },
      { key: "portrait", label: "写真", en: "Portrait" },
    ],
  },
  onShow() {
    if (this.getTabBar && this.getTabBar())
      this.getTabBar().setData({ selected: 1 });
    const type = wx.getStorageSync("beautyCategory");
    if (type) {
      this.setData({ type, category: "全部" });
      wx.removeStorageSync("beautyCategory");
    }
    this.filter();
    this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    const owner = favoriteOwner();
    if (owner !== this.favoriteOwner) {
      this.favoriteOwner = owner;
      this.setData({ favoriteIds: [] });
      this.filter();
    }
    this.setData({ loading: true });
    const r = await beauty.catalog();
    if (revision !== this.loadRevision) return;
    this.setData({ all: r.items, note: r.error, loading: false });
    // Public cards are usable as soon as they arrive; favorites are secondary.
    this.filter();
    if (owner)
      try {
        const favoritesRevision = this.favoritesRevision || 0;
        const f = await beauty.call("favorites");
        if (revision !== this.loadRevision || owner !== favoriteOwner() ||
            favoritesRevision !== (this.favoritesRevision || 0)) return;
        this.setData({ favoriteIds: f.ids || [] });
        this.filter();
      } catch (_) {}
  },
  filter() {
    const categories = [
      "全部",
      ...new Set(
        this.data.all
          .filter((t) => t.type === this.data.type)
          .map((t) => t.category)
          .filter(Boolean),
      ),
    ];
    this.setData({
      categories,
      items: filterTemplates(this.data.all, this.data).map((t) => ({
        ...t,
        favorited: this.data.favoriteIds.includes(t.id),
      })),
    });
  },
  changeType(e) {
    this.setData({ type: e.currentTarget.dataset.key, category: "全部" });
    this.filter();
  },
  changeCategory(e) {
    this.setData({ category: e.currentTarget.dataset.value });
    this.filter();
  },
  search(e) {
    this.setData({ search: e.detail.value });
    this.filter();
  },
  open(e) {
    beauty.openTemplate(e.detail.id);
  },
  async favorite(e) {
    if (!beauty.ensureLogin()) return;
    const owner = favoriteOwner();
    this.favoritesRevision = (this.favoritesRevision || 0) + 1;
    try {
      const f = await beauty.call("favorites", { id: e.detail.id });
      if (owner !== favoriteOwner()) return;
      this.setData({ favoriteIds: f.ids || [] });
      this.filter();
    } catch (err) {
      beauty.showError(err);
    } finally {
      // Also invalidate a read that began while the mutation was in flight.
      this.favoritesRevision++;
    }
  },
}, wx));
