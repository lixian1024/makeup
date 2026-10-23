const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function admin() {
  // 生成方案已归档；本阶段后台改为真实文件模板库。
  const html = fs.readFileSync(require('node:path').join(__dirname, '../prototype_v4/小美妆主 模板生产方案（归档）.dc.html'), 'utf8');
  const source = html.match(/<script type="text\/x-dc" data-dc-script>([\s\S]*?)<\/script>/)[1];
  const context = { DCLogic: class { setState(update) { Object.assign(this.state, typeof update === 'function' ? update(this.state) : update); } }, setTimeout: () => 0, clearTimeout() {} };
  vm.createContext(context);
  return vm.runInContext(source + '\nnew Component({})', context);
}

test('category presets keep reference images separate from user delivery and reject insufficient budget', () => {
  const a = admin();
  a.state.stage = 'launch';
  a.state.planType = 'portrait';
  a.renderVals().planRows.find(r => r.label === '现代写真').go();
  let v = a.renderVals();
  assert.equal(v.g.n, 18);
  assert.equal(v.g.outputs, 1);
  assert.equal(v.genRefCount, 72);
  a.state.g.budget = '1';
  const before = a.state.batches.length;
  a.renderVals().startBatch();
  assert.equal(a.state.batches.length, before);
});

test('successful planned batch items enter drafts once and reserve the category quota', () => {
  const a = admin();
  a.state.planType = 'hair';
  a.renderVals().planRows[0].go();
  a.renderVals().startBatch();
  for (let i = 0; i < 10; i++) a.tick();
  const batch = a.state.batches[0];
  assert.equal(batch.items.length, 1);
  assert.equal(a.state.drafts.filter(d => d.batch === batch.id).length, 1);
  a.tick();
  assert.equal(a.state.drafts.filter(d => d.batch === batch.id).length, 1);
  a.renderVals().goPlan();
  a.renderVals().planRows[0].go();
  const before = a.state.batches.length;
  a.renderVals().startBatch();
  assert.equal(a.state.batches.length, before);
});

test('publishing requires six trials, five passes and no critical issue, and cannot be repeated', () => {
  const a = admin();
  a.renderVals().runTrial();
  a.state.drafts[0].checks = [true, true, true];
  a.renderVals().trialIssue();
  assert.equal(a.renderVals().cur.canPublish, true);
  a.renderVals().trialHardIssue();
  assert.equal(a.renderVals().cur.canPublish, false);
  const before = a.state.lib.length;
  a.renderVals().publish();
  assert.equal(a.state.lib.length, before);
  a.renderVals().runTrial();
  a.renderVals().publish();
  a.renderVals().publish();
  assert.equal(a.state.lib.length, before + 1);
  a.renderVals().setDraftName({ target: { value: 'edited' } });
  assert.equal(a.state.drafts[0].trial, null);
  assert.equal(a.renderVals().cur.canPublish, false);
});
