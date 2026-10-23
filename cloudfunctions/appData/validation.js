const FORBIDDEN_KEYS = new Set([
  "photo", "photourl", "fileid", "image", "imagebase64", "base64",
  "landmarks", "facemesh", "localpath"
]);

const RATIO_NAMES = [
  "脸长宽比", "上庭占比", "中庭占比", "下庭占比", "眼间距比例",
  "平均眼宽", "鼻宽比例", "唇宽比例", "下颌颧宽比"
];

const PROFILE_OPTIONS = {
  ageRange: ["18岁以下", "18-24岁", "25-29岁", "30-34岁", "35-39岁", "40岁以上"],
  skinType: ["干性", "油性", "混合偏干", "混合偏油", "中性", "暂不确定"],
  skinTone: ["冷调", "暖调", "中性调", "暂不确定"],
  sensitivity: ["不敏感", "偶尔敏感", "容易敏感", "暂不确定"]
};

const PUBLIC_TEMPLATE_FIELDS = [
  "_id", "templateCode", "name", "en", "category", "tags", "desc", "color",
  "art", "status", "sortOrder", "accessLevel", "coverFileID", "effectFileID", "version"
];

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeStructuredValue(value, depth) {
  const currentDepth = depth || 0;
  if (currentDepth > 8) throw new Error("分析结果嵌套层级过深");
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return value.slice(0, 2000);
  if (Array.isArray(value)) {
    if (value.length > 100) throw new Error("分析结果数组过长");
    return value.map((item) => sanitizeStructuredValue(item, currentDepth + 1));
  }
  if (!isPlainObject(value)) return null;
  const output = {};
  Object.keys(value).forEach((key) => {
    if (!FORBIDDEN_KEYS.has(key.toLowerCase())) {
      output[key] = sanitizeStructuredValue(value[key], currentDepth + 1);
    }
  });
  return output;
}

function requireText(value, field, max) {
  if (typeof value !== "string" || !value.trim()) throw new Error(field + "不能为空");
  return value.trim().slice(0, max);
}

function validateReviewItems(items, field) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 6) throw new Error(field + "数量不符合要求");
  return items.map((item) => ({
    area: requireText(item && item.area, field + ".area", 20),
    title: requireText(item && item.title, field + ".title", 40),
    detail: requireText(item && item.detail, field + ".detail", 300)
  }));
}

function validateAnalysisResult(type, input) {
  const result = sanitizeStructuredValue(input);
  if (!isPlainObject(result)) throw new Error("分析结果格式无效");
  if (type === "makeup_review") {
    result.summary = requireText(result.summary, "summary", 160);
    result.good = validateReviewItems(result.good, "good");
    result.improve = validateReviewItems(result.improve, "improve");
  } else {
    if (!isPlainObject(result.quality) || typeof result.quality.passed !== "boolean") throw new Error("quality 格式无效");
    result.quality.message = requireText(result.quality.message, "quality.message", 160);
    result.geometryEngine = requireText(result.geometryEngine, "geometryEngine", 40);
    if (!result.quality.passed) {
      result.faceShape = "";
      result.structureTags = [];
      result.ratios = [];
      result.summary = result.quality.message;
      if (Buffer.byteLength(JSON.stringify(result), "utf8") > 100 * 1024) throw new Error("分析结果超过大小限制");
      return result;
    }
    result.faceShape = requireText(result.faceShape, "faceShape", 60);
    if (!Array.isArray(result.structureTags) || result.structureTags.length < 1 || result.structureTags.length > 12) throw new Error("structureTags 格式无效");
    result.structureTags = result.structureTags.map((item) => requireText(item, "structureTags", 40));
    if (!Array.isArray(result.ratios) || result.ratios.length !== RATIO_NAMES.length) throw new Error("ratios 必须包含固定9项");
    const ratioMap = new Map(result.ratios.map((item) => [item && item.name, item]));
    result.ratios = RATIO_NAMES.map((name) => {
      const item = ratioMap.get(name);
      if (!item) throw new Error("ratios 缺少：" + name);
      return { name, value: requireText(item.value, name + ".value", 40), hint: requireText(item.hint, name + ".hint", 120) };
    });
    result.summary = requireText(result.summary, "summary", 300);
  }
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > 100 * 1024) throw new Error("分析结果超过大小限制");
  return result;
}

function normalizeNumber(value, field, min, max) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error(field + "超出允许范围");
  return number;
}

function validateProfile(input) {
  const source = isPlainObject(input) ? input : {};
  const output = {};
  Object.keys(PROFILE_OPTIONS).forEach((key) => {
    const value = source[key];
    if (value === "" || value === undefined) output[key] = "";
    else if (PROFILE_OPTIONS[key].indexOf(value) === -1) throw new Error(key + "选项无效");
    else output[key] = value;
  });
  output.heightCm = normalizeNumber(source.heightCm, "身高", 80, 230);
  output.weightKg = normalizeNumber(source.weightKg, "体重", 20, 300);
  if (!Array.isArray(source.preferences)) throw new Error("美妆偏好格式无效");
  if (source.preferences.length > 12) throw new Error("美妆偏好数量过多");
  output.preferences = Array.from(new Set(source.preferences.map((item) => requireText(item, "美妆偏好", 30))));
  return output;
}

function publicTemplate(template) {
  const output = {};
  PUBLIC_TEMPLATE_FIELDS.forEach((key) => {
    if (template[key] !== undefined) output[key] = template[key];
  });
  return output;
}

module.exports = { RATIO_NAMES, publicTemplate, sanitizeStructuredValue, validateAnalysisResult, validateProfile };
