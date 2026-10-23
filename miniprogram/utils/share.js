const TITLE = '来小美妆主，发现适合自己的新风格';
const HOME = '/pages/index/index';
// Always supply a bundled public image: the default screenshot may contain a
// user's balance, original photo or private report.
const IMAGE = '/assets/organic/hero-peach.jpg';
function sharePage(name, definition, native) {
  const load = definition.onLoad, show = definition.onShow;
  return {
    ...definition,
    onLoad(options = {}) {
      if (options.sharePreview === '1') {
        this.setData({sharePreview: true, loading: false});
        return;
      }
      return load && load.call(this, options);
    },
    onShow() {
      if (native.showShareMenu) native.showShareMenu({menus:['shareAppMessage', 'shareTimeline']});
      if (this.data.sharePreview) return;
      return show && show.call(this);
    },
    onShareAppMessage() {
      if (name === 'template' && this.data.item && !this.data.item.sample) {
        return {title:this.data.item.name + ' · 小美妆主',
          path:'/pages/template/template?id=' + encodeURIComponent(this.data.item.id), imageUrl:IMAGE};
      }
      const code = name === 'center' && this.data.view === 'invite' && this.data.invite?.code;
      return {title:TITLE, path:HOME + (code ? '?invite=' + encodeURIComponent(code) : ''), imageUrl:IMAGE};
    },
    // Timeline cannot choose another path. A public landing on the current
    // route avoids sending task IDs or loading personal data in single-page mode.
    onShareTimeline() {
      return {title:TITLE, query:'sharePreview=1', imageUrl:IMAGE};
    },
  };
}
module.exports = { sharePage };
