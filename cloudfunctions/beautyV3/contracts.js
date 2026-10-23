const TYPES = {
  diagnosis: "面部分析",
  hair: "换个发型",
  makeup: "试试妆容",
  portrait: "生成写真",
  problem: "妆后点评",
};
const UNMEASURED_NUMBER = /(?:\d+(?:\.\d+)?\s*[:：/]\s*\d|\d+(?:\.\d+)?\s*[%％倍]|(?:三庭|长宽比|比值|比例)[^。\n]{0,30}\d)/;
function text(v, n = 200) {
  return typeof v === "string" ? v.trim().slice(0, n) : "";
}
function ownedInput(fileID, openid) {
  if (typeof fileID !== "string" || !fileID.startsWith("cloud://"))
    return false;
  const tail = fileID.split("/beauty-inputs/");
  return (
    tail.length === 2 &&
    tail[1].split("/").length === 2 &&
    tail[1].split("/")[0] === openid &&
    /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(tail[1].split("/")[1])
  );
}
function profile(input = {}) {
  const gender = text(input.gender, 4) || "女";
  if (!["女", "其他"].includes(gender))
    throw new Error("请选择服务范围中的性别");
  const numeric = (v, min, max, label) => {
    if (v === "" || v == null) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max)
      throw new Error(label + "填写不正确");
    return n;
  };
  return {
    gender,
    nickname: text(input.nickname, 24),
    heightCm: numeric(input.heightCm, 100, 230, "身高"),
    weightKg: numeric(input.weightKg, 25, 250, "体重"),
    preferences: Array.isArray(input.preferences)
      ? [
          ...new Set(input.preferences.map((v) => text(v, 20)).filter(Boolean)),
        ].slice(0, 10)
      : [],
  };
}
function items(v) {
  return Array.isArray(v)
    ? v
        .slice(0, 20)
        .map((x) => ({
          title: text(x.title || x.area, 60),
          detail: text(x.detail || x.action, 600),
        }))
        .filter((x) => x.title && x.detail)
    : [];
}
function filterUnmeasuredProse(raw) {
  const clean = (value, fallback) => {
    if (typeof value !== "string" || !value.trim()) return value;
    // Drop the whole unsupported claim; never turn an invented number into a
    // seemingly measured qualitative fact. Retain independent observations.
    return (value.match(/[^。！？；;\n]+[。！？；;\n]?/g) || [])
      .filter(sentence => !UNMEASURED_NUMBER.test(sentence)).join("").trim() || fallback;
  };
  const result = { ...raw };
  for (const key of ["overall", "features", "hair", "color"]) {
    const part = raw[key];
    if (!part || typeof part !== "object" || Array.isArray(part)) continue;
    if (key !== "color") {
      const observations = [part.summary, ...items(part.items).map(row => row.detail)];
      if (observations.some(value => typeof value === "string" && value.trim()) &&
          !observations.some(value => typeof clean(value, "") === "string" && clean(value, "").trim()))
        throw new Error("有效观察内容不足，本次未生成报告，请更换清晰照片");
    }
    const fallback = "本次照片无法可靠测量相关比例，仅提供可见外观参考。";
    result[key] = { ...part,
      summary: clean(part.summary, fallback),
      confidence: clean(part.confidence, "单张照片仅供参考，请在自然光下复核。"),
      ...Object.fromEntries(['items', ...(key === 'color' ? ['makeup', 'outfit'] : [])]
        .filter(list => Array.isArray(part[list]))
        .map(list => [list, part[list].filter(row => row && typeof row === 'object').map(row => ({
          ...row, title:clean(row.title || row.area, '观察范围'), detail:clean(row.detail || row.action, fallback),
        }))])),
      ...(key === 'color' ? Object.fromEntries(['undertone','lightness','saturation','contrast']
        .map(field => [field, clean(part[field], '本次照片不足以可靠判断，请在自然光下复核。')])) : {}),
    };
  }
  return result;
}
function reportManifest(raw, keys, titles, task) {
  if (!Array.isArray(raw.reports) || raw.reports.length !== keys.length || keys.some((key, i) => raw.reports[i]?.key !== key))
    throw new Error('报告图片不完整');
  const reports = raw.reports.map(row => {
    const fileID = text(row.imageFileID, 500);
    const expected = task?.fileID?.split('/beauty-inputs/')[0] + `/beauty-results/${task?.openid}/${task?.id}-${row.key}.png`;
    if (!/^cloud:\/\/[^/\s]+\/beauty-results\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+-(overall|features|hair|color|review)\.png$/.test(fileID) || (task && fileID !== expected))
      throw new Error('报告图片路径无效');
    return { key: row.key, title: titles[row.key], imageFileID: fileID };
  });
  if (raw.imageFileID && raw.imageFileID !== reports[0].imageFileID) throw new Error('报告主图无效');
  return reports;
}
function validateResult(type, raw = {}, geometry, task) {
  if (type === "diagnosis") {
    const prose = ["overall", "features", "hair", "color"]
      .flatMap((key) => {
        const part = raw[key] || {};
        return [
          part.summary,
          part.confidence,
          ...(key === 'color' ? [part.undertone,part.lightness,part.saturation,part.contrast] : []),
          ...[...items(part.items),...(key === 'color' ? [...items(part.makeup),...items(part.outfit)] : [])]
            .flatMap((row) => [row.title, row.detail]),
        ];
      })
      .filter(Boolean)
      .join("\n");
    if (
      UNMEASURED_NUMBER.test(prose)
    ) {
      throw new Error(
        "报告包含无可信来源的定量比例，请重新生成；测量数据仅能来自独立检测服务",
      );
    }

    if (
      !raw.overall ||
      !raw.features ||
      !raw.hair ||
      !raw.color ||
      !text(raw.overall.summary) ||
      !text(raw.features.summary) ||
      !text(raw.hair.summary) ||
      !text(raw.color.summary)
    )
      throw new Error("面部报告缺少必要模块");
    const palette = (v) =>
      Array.isArray(v)
        ? v
            .filter((x) => /^#[0-9a-f]{6}$/i.test(x.hex))
            .slice(0, 12)
            .map((x) => ({ name: text(x.name, 30), hex: x.hex }))
        : [];
    if (
      !items(raw.features.items).length ||
      !items(raw.hair.items).length ||
      !palette(raw.color.recommended).length
    )
      throw new Error("面部报告内容不完整");
    const ratios =
      geometry &&
      geometry.quality &&
      geometry.quality.passed &&
      Array.isArray(geometry.ratios)
        ? geometry.ratios
            .filter((x) => x.name === "脸长宽比")
            .map((x) => ({
              name: x.name,
              value: text(String(x.value), 30),
              hint: "检测器面部边界比例，仅作参考",
            }))
        : [];
    let reports;
    if (raw.reports !== undefined || raw.reportVersion === 'layered-v2') {
      const keys = raw.reportVersion === 'layered-v2' || raw.reports?.length === 4 ? ['overall', 'features', 'hair', 'color'] : ['overall', 'features', 'hair'];
      reports = reportManifest(raw, keys, { overall:'面部分析报告', features:'五官分析报告', hair:'发型分析报告', color:'色彩分析报告' }, task);
    }
    return {
      ...(reports ? { reports, imageFileID: reports[0].imageFileID, reportVersion:reports.length === 4 ? 'layered-v2' : 'layered-v1', geometryEngine:text(raw.geometryEngine,100) } : {}),
      overall: {
        summary: text(raw.overall.summary, 1000),
        items: items(raw.overall.items),
      },
      features: {
        summary: text(raw.features.summary, 600),
        items: items(raw.features.items),
        ratios,
        measurementNote:
          "三庭：无法可靠测量。当前照片未提供经过校准的发际线定位，不输出估算比例。",
      },
      hair: {
        summary: text(raw.hair.summary, 600),
        items: items(raw.hair.items),
      },
      color: {
        summary: text(raw.color.summary, 600),
        confidence: text(raw.color.confidence, 100),
        undertone: text(raw.color.undertone, 80),
        lightness: text(raw.color.lightness, 80),
        saturation: text(raw.color.saturation, 80),
        contrast: text(raw.color.contrast, 80),
        base: palette(raw.color.base),
        makeup: items(raw.color.makeup).slice(0, 6),
        outfit: items(raw.color.outfit).slice(0, 6),
        recommended: palette(raw.color.recommended),
        avoid: palette(raw.color.avoid),
        items: items(raw.color.items),
        note: "基于照片的色彩倾向参考，不等同于线下个人色彩实测。",
      },
    };
  }
  if (type === "problem") {
    const good = items(raw.good),
      improve = items(raw.improve);
    if (!text(raw.summary) || !improve.length)
      throw new Error("妆后点评缺少建议");
    const reports = raw.reports !== undefined || raw.reportVersion === 'review-v1' || raw.imageFileID
      ? reportManifest(raw, ['review'], { review:'妆后点评报告' }, task) : undefined;
    return { summary: text(raw.summary, 1000), good, improve,
      ...(reports ? { reports, imageFileID:reports[0].imageFileID, reportVersion:'review-v1' } : {}),
    };
  }
  if (!text(raw.imageFileID, 500).startsWith("cloud://"))
    throw new Error("没有生成有效图片");
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .slice(0, 15)
        .map((x) => ({
          title: text(x.title, 60),
          action: text(x.action, 600),
          tools: text(x.tools, 150),
        }))
        .filter((x) => x.title && x.action)
    : [];
  if (type !== "portrait" && !steps.length)
    throw new Error("缺少必要的操作步骤");
  return {
    imageFileID: raw.imageFileID,
    steps,
    summary: text(raw.summary, 800),
    note: "AI 生成效果，仅供风格参考。",
  };
}
function publicTemplate(t) {
  const keys = [
    "id",
    "name",
    "type",
    "category",
    "cost",
    "version",
    "cover",
    "gallery",
    "description",
    "requirements",
    "tags",
    "status",
    "duration",
  ];
  return Object.fromEntries(
    keys.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]),
  );
}
function validateImageResult(raw) {
  // Only the persisted image stage may omit a hair/makeup tutorial.
  const result = validateResult('portrait', raw);
  return { ...result, steps: [] };
}
module.exports = {
  TYPES,
  text,
  ownedInput,
  profile,
  validateResult,
  filterUnmeasuredProse,
  validateImageResult,
  publicTemplate,
};
