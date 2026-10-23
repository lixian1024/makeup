const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { createStore } = require('./template-library-store');
const ROOT = path.resolve(__dirname, '..');
const readJSON = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

function readComponent(root, file, expression) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const source = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  return JSON.parse(JSON.stringify(vm.runInNewContext(source + '\n' + expression, { DCLogic: class {}, setTimeout() {}, clearTimeout() {} }, { timeout: 1000 })));
}

function buildInventory(root = ROOT) {
  const now = new Date().toISOString();
  const records = [];
  const materials = [];
  const asset = (file, role, note = '') => {
    if (!fs.existsSync(path.join(root, file))) throw new Error('登记素材不存在：' + file);
    const bytes = fs.readFileSync(path.join(root, file));
    return { path: file, role, note, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  };
  const add = (record, original) => records.push({
    ...record, revision: 1, notes: '', parameters: [], steps: [], palette: [], requirements: '', changeScope: '', output: '', prompt: '', review: [], assets: [],
    ...record, original, createdAt: now, updatedAt: now
  });
  const currentSource = 'miniprogram/data/catalog.js';
  // 只读取已知本地定义；不读取环境变量、云凭据或任意生成结果元数据。
  for (const t of require(path.join(root, currentSource))) add({
    id: 'current-' + t.id, name: t.name, type: t.type, category: t.category, kind: 'reference', description: t.description, tags: t.tags,
    requirements: t.requirements, source: { group: 'current', label: '当前小程序设计参考', path: currentSource, originalId: t.id, originalStatus: t.status, note: '原记录标明 sample；封面用于设计示意，未证明能复现对应妆发。' },
    assets: [asset('miniprogram' + t.cover, '设计参考封面', '设计示意素材，不能作为已验证效果的证据')]
  }, t);

  const v4file = 'prototype_v4/小美妆主 小程序原型.dc.html';
  const v4 = readComponent(root, v4file, '({ templates: Component.D.TPL, requirements: Component.D.REQS, change: Component.D.CHANGE, output: Component.D.OUT })');
  for (const t of v4.templates) add({
    id: 'v4-' + t.id, name: t.name, type: t.cat, category: t.sub, kind: 'reference', description: t.desc, tags: [],
    parameters: t.params || [], palette: t.pal || [], requirements: (v4.requirements[t.cat] || []).join('；'), changeScope: v4.change[t.cat], output: v4.output[t.cat],
    source: { group: 'v4', label: 'V4 小程序原型', path: v4file, originalId: t.id, originalStatus: t.offline ? '原型中演示下架' : '原型示例', note: '参数来自原型静态定义；图片槽没有已登记的模板参考图。' }
  }, t);

  const v3file = 'prototype-v3/app.js';
  const v3src = fs.readFileSync(path.join(root, v3file), 'utf8');
  const start = v3src.indexOf('const templates = [');
  const end = v3src.indexOf('const kindNames', start);
  const v3 = vm.runInNewContext(v3src.slice(start,end) + '\ntemplates', { assets: { fresh: './assets/fresh.jpg', editorial: './assets/editorial.jpg', source: './assets/profile.png' } }, { timeout: 1000 });
  for (const t of v3) add({
    id: 'v3-' + t.id, name: t.title, type: t.kind === 'photo' ? 'portrait' : t.kind, category: t.sub, kind: 'reference', description: t.desc, tags: [...t.tags], requirements: t.requires, changeScope: t.scope,
    source: { group: 'v3', label: 'V3 历史原型', path: v3file, originalId: t.id, originalStatus: '演示定义', note: '封面和积分属于历史原型示意，未接入正式模板库。' },
    assets: t.img ? [asset('prototype-v3/' + t.img.replace('./',''), '历史原型示意图')] : []
  }, JSON.parse(JSON.stringify(t)));

  const archive = 'prototype_v4/小美妆主 模板生产方案（归档）.dc.html';
  const admin = readComponent(root, archive, 'new Component({}).state');
  for (const t of admin.drafts) add({
    id: 'admin-draft-' + t.id, name: t.name, type: { 妆容: 'makeup', 发型: 'hair', 写真: 'portrait' }[t.type], category: t.sub, kind: 'reference', description: t.desc, tags: t.tags,
    parameters: t.params || [], steps: t.steps || [], source: { group: 'admin', label: '旧后台演示草稿', path: archive, originalId: t.id, originalStatus: t.status, note: '旧后台初始演示数据；勾选审核、试生成及成本均非真实业务记录。' }
  }, t);
  admin.lib.forEach((t,i) => add({
    id: 'admin-library-' + (i+1), name: t.name, type: { 妆容: 'makeup', 发型: 'hair', 写真: 'portrait' }[t.type], category: '', kind: 'reference', description: '', tags: [],
    source: { group: 'admin', label: '旧后台演示列表', path: archive, originalId: 'lib-' + (i+1), originalStatus: t.on ? '原型中演示已发布' : '原型中演示已下架', note: '只有名称、演示版本和统计值，缺少参考图与完整方案；不是线上已发布模板。' }
  }, t));

  const testDir = 'output/model-compare-20261017/makeup-model';
  const summary = readJSON(root, testDir + '/summary.json');
  const review = readJSON(root, testDir + '/review.json');
  for (const t of summary.results) if (t.status === 'success' && t.input_image_count === 0) add({
    id: 'model-makeup-' + t.model, name: '玫瑰豆沙通勤妆 · ' + (t.model === 'qwen' ? 'Qwen' : 'Sunburst') + ' 候选', type: 'makeup', category: '通勤', kind: 'candidate',
    description: '真实文生图测试产物。每个模型仅一次，尚未完成跨人物复现、教程与正式发布审核。', tags: ['文生图测试','待审核'],
    prompt: t.prompt || fs.readFileSync(path.join(root,testDir,'prompt.txt'),'utf8'), review: review[t.model] || [],
    parameters: [['模型',t.model_id],['尺寸',t.width + ' × ' + t.height],['输入图片','0 张'],['生成日期',summary.date]],
    source: { group: 'model-test', label: '真实模型测试候选', path: testDir + '/summary.json', originalId: t.model, originalStatus: '图片已生成；尚未审核发布', note: review.conclusion },
    assets: [asset(testDir + '/' + t.file, '模型生成参考图')]
  }, { model: t.model_id, task: t.task, inputImageCount: t.input_image_count, generatedFile: t.file, status: t.status, settings: t.settings });

  const covers = 'output/organic-v3-preview/assets/makeup-templates';
  for (const name of fs.readdirSync(path.join(root,covers)).filter(n => n.endsWith('.webp')).sort()) materials.push({
    id: 'cover-' + path.basename(name,'.webp'), kind: 'legacy-cover', name, description: '历史导出封面，缺少可对应的完整模板资料；单独登记，不计为一套模板。', ...asset(covers + '/' + name,'历史封面')
  });
  const screenshots = ['20261017033617_162','20261017033615_160','20261017033613_159','20261017033616_161','20261017130542_165','20261017130542_164','20261017130542_163','20261017130542_168','20261017130542_166','20261017130542_167'];
  screenshots.forEach((suffix,i) => {
    const file = 'reference/微信图片_' + suffix + '_2.jpg';
    materials.push({ id: 'reference-' + (i+1), kind: 'reference-screenshot', name: '用户提供的列表／详情参考 ' + (i+1), description: '整页参考截图，包含多张图与界面；尚未拆分、授权核对或整理为独立模板。', ...asset(file,'界面参考截图') });
  });
  return {
    schemaVersion: 1, revision: 1, createdAt: now, updatedAt: now,
    storage: { catalog: 'data/template-library/catalog.json', snapshot: 'prototype_v4/template-library-data.js', mode: 'local-files', cloudStatus: 'not-verified', cloudCollections: ['v3_templates','makeup_templates'], note: '此目录只覆盖已盘点的本地来源，未读取或修改云端。设计示例、真实测试候选均未被认定为正式上架模板。' },
    records, materials,
    excluded: [{ path: 'output/model-compare-20261017/summary.json', count: 6, reason: '基于真实人物照片的试妆、试发和写真结果，属于个人任务测试，不作为通用模板导入。' }, { path: 'output/model-compare-20261017/reference-tryon/summary.json', count: 2, reason: '基于真实人物的报告样式测试，属于个人结果，不作为模板导入。' }, { path: archive, count: 120, reason: '生产计划中的 120 个选题名称仅是规划；无独立完整模板记录，不计入现有模板。' }]
  };
}

if (require.main === module) {
  // 用户已明确淘汰旧资料。保留盘点代码供溯源，禁止再次初始化旧库。
  throw new Error('旧模板导入已永久停用：旧示例与测试候选已按用户要求清空。请只登记本轮新制作并待审核的样板，不可恢复旧批次。');
  /* 原首次盘点流程仅保留为代码历史，不再可执行。
  const file = path.join(ROOT,'data/template-library/catalog.json');
  if (fs.existsSync(file)) throw new Error('资料文件已存在，禁止重新导入覆盖编辑。需要更新快照请运行 npm run templates:snapshot。');
  const data = buildInventory();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data,null,2) + '\n', { mode: 0o600 });
  createStore().refreshSnapshot();
  console.log(`已登记 ${data.records.length} 条模板资料、${data.materials.length} 项素材。示例未转成正式模板，云端未核验。`);
  */
}
module.exports = { buildInventory };
