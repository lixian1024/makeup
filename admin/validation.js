'use strict';
function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  throw error;
}

function validateChanges(changes, publication = false) {
  const allowed = { name: 120, type: 20, category: 80, description: 6000, notes: 4000, tags: 12, requirements: 2000, ...(publication ? {cost:1,status:1} : {}) };
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) fail('请提供需要修改的资料');
  const clean = {};
    for (const key of Object.keys(changes)) {
      if (!Object.hasOwn(allowed, key)) fail('该字段不能修改：' + key);
      const value = changes[key];
      if (key === 'cost') {
        if (!Number.isSafeInteger(value) || value < 1 || value > 100000) fail('积分价格须为 1—100000 的整数');
        clean.cost=value;
      } else if (key === 'status') {
        if (!['published','draft'].includes(value)) fail('请选择上架或下架');
        clean.status=value;
      } else if (key === 'tags') {
        if (!Array.isArray(value) || value.length > 12 || value.some(v => typeof v !== 'string' || !v.trim() || v.length > 40)) fail('标签最多 12 个，每个 1—40 字');
        clean.tags = [...new Set(value.map(v => v.trim()))];
      } else {
        if (typeof value !== 'string' || value.length > allowed[key]) fail('字段格式或长度不正确：' + key);
        clean[key] = value.trim();
      }
    }
    if (Object.hasOwn(clean, 'name') && !clean.name) fail('模板名称不能为空');
    if (Object.hasOwn(clean, 'type') && !['hair','makeup','portrait'].includes(clean.type)) fail('模板类型不支持');
    return clean;
}


module.exports={fail,validateChanges};
