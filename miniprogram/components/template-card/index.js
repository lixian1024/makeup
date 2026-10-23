Component({
  properties: {
    compact: { type: Boolean, value: false },
    item: { type: Object, value: {} },
  },
  methods: {
    open() {
      this.triggerEvent("open", { id: this.data.item.id });
    },
    favorite() {
      this.triggerEvent("favorite", { id: this.data.item.id });
    },
  },
});
