const { createCanvas } = require("@napi-rs/canvas");
const { Page, around } = require("./report-page");
const { bounds } = require("./report-geometry");
const INK = "#593f49",
  MUTED = "#75666d",
  ACCENT = "#8d4a61",
  SOFT = "#f5e8ed";

function validateGeometry(photo, g) {
  if (
    !g ||
    g.width !== photo.width ||
    g.height !== photo.height ||
    !g.regions?.oval
  )
    throw new Error("定位结果与照片不一致");
  return bounds(g.regions.oval);
}
function heading(p, title, subtitle) {
  p.text(66, 66, "小美妆主 · PERSONAL BEAUTY NOTES", 24, ACCENT, true);
  p.text(64, 112, title, 66, INK, true);
  p.block([68, 207, 1268, 46], subtitle, 25, MUTED);
}
function caption(p, box, title) {
  p.card(box, SOFT, 22, null);
  p.text(box[0] + 24, box[1] + 17, title, 31, ACCENT, true);
}
function swatches(p, rows, box, columns = 3, limit = 6) {
  const values = Array.isArray(rows)
    ? rows.filter((x) => /^#[0-9a-f]{6}$/i.test(x.hex)).slice(0, limit)
    : [];
  if (!values.length) {
    p.block(box, "本次未获得足够依据，请在自然光下补拍后复核。", 25, MUTED);
    return;
  }
  const [x, y, w, h] = box,
    cols = Math.min(columns, values.length);
  const cellW = w / cols,
    cellH = h / Math.ceil(values.length / cols);
  values.forEach((v, i) => {
    const sx = x + (i % cols) * cellW,
      sy = y + Math.floor(i / cols) * cellH;
    p.card(
      [sx + 6, sy, cellW - 18, Math.min(58, cellH * 0.48)],
      v.hex,
      12,
      "#dfd3d8",
    );
    p.block(
      [sx + 4, sy + Math.min(58, cellH * 0.48) + 8, cellW - 14, cellH * 0.4],
      v.name || "参考色",
      22,
      MUTED,
    );
  });
}
function advice(p, rows, fallback, box) {
  const selected = (rows || []).slice(0, 3);
  const copy = selected.length
    ? selected.map((r) => `${r.title}：${r.detail}`).join("\n")
    : fallback;
  p.block(box, copy, 27, INK);
}
// Samples are actual photo pixels, not a calibrated skin measurement or a model guess.
function skinSamples(photo, face) {
  const w = face[2] - face[0],
    h = face[3] - face[1],
    canvas = createCanvas(9, 9),
    ctx = canvas.getContext("2d");
  return [
    [0.38, 0.23],
    [0.62, 0.23],
    [0.28, 0.55],
    [0.72, 0.55],
    [0.37, 0.74],
    [0.63, 0.74],
  ].map(([u, v]) => {
    const size = Math.max(2, Math.min(w, h) * 0.035);
    ctx.clearRect(0, 0, 9, 9);
    ctx.drawImage(
      photo.image,
      face[0] + w * u - size / 2,
      face[1] + h * v - size / 2,
      size,
      size,
      0,
      0,
      9,
      9,
    );
    const pixels = ctx.getImageData(0, 0, 9, 9).data;
    const channels = [0, 1, 2].map(
      (ch) =>
        Array.from({ length: 81 }, (_, i) => pixels[i * 4 + ch]).sort(
          (a, b) => a - b,
        )[40],
    );
    return "#" + channels.map((n) => n.toString(16).padStart(2, "0")).join("");
  });
}
function renderColorReport(photo, color = {}, g) {
  const face = validateGeometry(photo, g),
    fh = face[3] - face[1];
  const p = new Page(photo, g, ACCENT);
  heading(
    p,
    "色彩分析报告",
    color.summary || "单张照片的色彩倾向 · 妆容与穿搭配色参考",
  );
  p.photo(around(face, 1.9, 2.25, fh * 0.12), [64, 264, 576, 650]);
  caption(p, [664, 264, 680, 320], "肤色与对比度小结");
  const metrics = [
    ["冷暖倾向", color.undertone],
    ["明度倾向", color.lightness],
    ["饱和倾向", color.saturation],
    ["对比倾向", color.contrast],
  ];
  metrics.forEach(([label, value], i) =>
    p.block(
      [690, 327 + i * 49, 628, 44],
      `${label}：${value || "本次照片不足以可靠判断"}`,
      27,
      INK,
    ),
  );
  p.block(
    [690, 535, 628, 40],
    color.confidence || "请结合自然光照片复核",
    23,
    MUTED,
  );
  caption(p, [664, 604, 680, 310], "脸部肤色参考");
  p.photo(around(face, 1.04, 0.43, -fh * 0.13), [688, 668, 632, 115]);
  const samples = skinSamples(photo, face);
  samples.forEach((hex, i) =>
    p.card([688 + i * 106, 808, 94, 49], hex, 10, "#dfd3d8"),
  );
  p.text(690, 875, "原照局部取样 · 受光线与妆容影响", 22, MUTED);
  caption(p, [64, 944, 1280, 180], "基础配色参考");
  swatches(
    p,
    color.base?.length ? color.base : color.recommended,
    [86, 1008, 1238, 100],
    8,
    8,
  );
  caption(p, [64, 1148, 626, 260], "候选配色 · 对照试色");
  swatches(p, color.recommended, [83, 1216, 590, 177]);
  caption(p, [718, 1148, 626, 260], "高饱和色 · 对照试色");
  swatches(p, color.avoid, [737, 1216, 590, 177]);
  caption(p, [64, 1432, 626, 240], "妆容配色建议");
  advice(
    p,
    color.makeup,
    color.items?.find((x) => /妆|唇|眼/.test(x.title))?.detail || color.summary,
    [88, 1498, 578, 154],
  );
  caption(p, [718, 1432, 626, 240], "穿搭配色建议");
  advice(
    p,
    color.outfit,
    color.items?.find((x) => /服|穿|搭/.test(x.title))?.detail || color.summary,
    [742, 1498, 578, 154],
  );
  // Color combinations are labeled swatch plans, never simulated recolored portraits.
  const palette = (color.recommended || []).filter((v) =>
    /^#[0-9a-f]{6}$/i.test(v.hex),
  );
  for (let i = 0; i < 2; i++) {
    const x = 64 + i * 654;
    caption(
      p,
      [x, 1696, 626, 226],
      i ? "配色方案 B · 层次点缀" : "配色方案 A · 日常搭配",
    );
    p.photo(around(face, 1.7, 1.8), [x + 22, 1763, 110, 138]);
    const picks = palette.length
      ? [0, 1, 2].map((_, j) => palette[(i + j) % palette.length])
      : [];
    swatches(p, picks, [x + 151, 1773, 451, 114], 3, 3);
  }
  p.footer(
    "原照与色卡用于搭配参考，不等同于线下个人色彩实测。\n光线、滤镜、白平衡与妆容会影响判断，建议在自然光下补拍复核。",
  );
  return { key: "color", title: "色彩分析报告", bytes: p.bytes() };
}
function renderReviewReport(photo, review, g) {
  const face = validateGeometry(photo, g),
    r = g.regions,
    fh = face[3] - face[1],
    fw = face[2] - face[0];
  const p = new Page(photo, g, ACCENT);
  heading(p, "妆后点评报告", "保留可见妆面观察 · 从一处细节开始调整");
  p.photo(around(face, 1.9, 2.3, fh * 0.12), [64, 282, 624, 744]);
  caption(p, [712, 282, 632, 744], "妆容观察与照片局限");
  p.block([738, 357, 580, 148], review.summary, 31, INK);
  p.text(738, 526, "可见妆面观察", 34, ACCENT, true);
  const good = review.good?.slice(0, 3) || [];
  good.forEach((row, i) => {
    const y = 586 + i * 139;
    p.text(738, y, `✓ ${row.title}`, 29, ACCENT, true);
    p.block([763, y + 46, 548, 83], row.detail, 26, INK);
  });
  if (!good.length)
    p.block(
      [738, 598, 576, 230],
      "本次未获得足够明确的妆容优点依据，可结合下方建议再观察。",
      28,
      MUTED,
    );
  const eye = bounds([
    ...r.browLeft,
    ...r.browRight,
    ...r.eyeLeft,
    ...r.eyeRight,
  ]);
  const regions = [
    ["眉眼细节", around(eye, 1.2, 1.45)],
    [
      "底妆细节",
      [
        face[0] + fw * 0.16,
        face[1] + fh * 0.43,
        face[0] + fw * 0.43,
        face[1] + fh * 0.72,
      ],
    ],
    ["唇部细节", around(bounds(r.lips), 1.8, 2.6)],
  ];
  regions.forEach(([title, crop], i) => {
    const x = 64 + i * 434;
    p.card([x, 1054, 412, 270], SOFT, 22, null);
    p.text(x + 24, 1074, title, 29, ACCENT, true);
    p.photo(crop, [x + 20, 1126, 372, 176]);
  });
  p.text(68, 1343, "优先调整 · 按顺序尝试", 30, ACCENT, true);
  review.improve.slice(0, 3).forEach((row, i) => {
    const y = 1390 + i * 178;
    p.card([64, y, 1280, 164], "#fffcfd", 22, "#e4d4dc");
    p.card([86, y + 28, 69, 69], SOFT, 35, null);
    p.text(101, y + 44, `0${i + 1}`, 29, ACCENT, true);
    p.block([180, y + 24, 277, 116], row.title, 31, ACCENT, true);
    p.block([479, y + 24, 836, 116], row.detail, 28, INK);
  });
  p.footer(
    "人像与细节图均直接裁切本次原照，没有重绘或修改妆容。\n点评仅依据照片可见效果，光线与滤镜会影响判断；完整文字建议可在任务中展开查看。",
  );
  return { key: "review", title: "妆后点评报告", bytes: p.bytes() };
}
module.exports = { renderColorReport, renderReviewReport };
