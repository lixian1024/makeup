const TYPES = [
  {
    key: "diagnosis",
    label: "面部分析",
    en: "Face analysis",
    icon: "face",
    desc: "五官 · 发型 · 个人色彩",
  },
  {
    key: "hair",
    label: "换个发型",
    en: "Hair",
    icon: "hair",
    desc: "发型效果 + 简单步骤",
  },
  {
    key: "makeup",
    label: "试试妆容",
    en: "Makeup",
    icon: "makeup",
    desc: "妆后效果 + 化妆步骤",
  },
  {
    key: "portrait",
    label: "生成写真",
    en: "Portrait",
    icon: "portrait",
    desc: "婚纱 · 古装 · 武侠 · 证件照",
  },
  {
    key: "problem",
    label: "妆后点评",
    en: "Makeup review",
    icon: "spark",
    desc: "妆容优点 · 改进建议",
  },
];
const STATUS = {
  queued: "等待执行",
  processing: "正在生成",
  image_ready: "图片已生成 · 教程准备中",
  completed: "已完成",
  failed: "未完成",
  cancelled: "已取消",
  deleted: "已删除",
};
function dateText(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function filterTemplates(items, { type, search = "", category = "全部" } = {}) {
  const q = search.trim().toLowerCase();
  return items.filter(
    (t) =>
      (!type || t.type === type) &&
      (category === "全部" || t.category === category) &&
      (!q ||
        [t.name, t.description, ...(t.tags || [])]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
}
function filterTasks(items, { status = "all", type = "all" } = {}) {
  return items.filter(
    (t) =>
      t.status !== "deleted" &&
      (type === "all" || t.type === type) &&
      (status === "all" ||
        (status === "active"
          ? ["queued", "processing", "image_ready"].includes(t.status)
          : t.status === status)),
  );
}
function taskView(t) {
  const kind = TYPES.find((x) => x.key === t.type) || TYPES[0];
  return {
    ...t,
    typeLabel: kind.label,
    icon: kind.icon,
    statusText: STATUS[t.status] || "状态待更新",
    timeText: dateText(t.createdAt),
    active: ["queued", "processing", "image_ready"].includes(t.status),
    hasImage: Boolean(t.result && t.result.imageUrl),
    pointsText:
      (t.status === "completed"
        ? "消耗 "
        : ["failed", "cancelled"].includes(t.status)
          ? "已返还 "
          : "预占 ") +
      t.cost +
      " 积分",
  };
}
function reportSections(r = {}) {
  return [
    { key: "overall", label: "总体" },
    { key: "features", label: "五官" },
    { key: "hair", label: "发型" },
    { key: "color", label: "色彩" },
  ].map((t) => ({
    ...t,
    ...(r[t.key] || {}),
    items: (r[t.key] && r[t.key].items) || [],
    ratios: (r[t.key] && r[t.key].ratios) || [],
    imageUrl: (r.reports || []).find(report => report.key === t.key)?.imageUrl || "",
  }));
}
module.exports = {
  TYPES,
  STATUS,
  dateText,
  filterTemplates,
  filterTasks,
  taskView,
  reportSections,
};
