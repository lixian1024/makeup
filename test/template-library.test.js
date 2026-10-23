const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createStore, selectRecords } = require('../scripts/template-library-store');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'makeup-library-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'catalog.json');
  const snapshotFile = path.join(root, 'snapshot.js');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, revision: 1, records: [
    { id: 'a', revision: 1, type: 'makeup', name: '豆沙妆', category: '通勤', kind: 'reference', source: { group: 'current', label: '当前小程序' }, description: '低饱和唇色', tags: ['自然'], notes: '', original: { sample: true }, assets: [] },
    { id: 'b', revision: 1, type: 'hair', name: '自然锁骨发', category: '长发', kind: 'reference', source: { group: 'legacy', label: '旧原型' }, description: '', tags: ['自然'], assets: [] }
  ], materials: [], excluded: [] }));
  return { root, file, snapshotFile, store: createStore({ root, file, snapshotFile }) };
}

test('filters combine type, provenance and search while preserving separate source records', t => {
  const { store } = fixture(t);
  const items = store.read().records;
  assert.equal(selectRecords(items, { type: 'makeup', q: '自然', source: 'current' })[0].id, 'a');
  assert.equal(selectRecords(items, { type: 'hair', source: 'current' }).length, 0);
  assert.equal(selectRecords(items, { q: '锁骨', kind: 'candidate' }).length, 0);
  assert.equal(items.length, 2);
  assert.throws(() => store.get('missing'), /不存在/);
});

test('editing survives a new store instance and updates the offline snapshot without promoting reference data', t => {
  const { root, file, snapshotFile, store } = fixture(t);
  const saved = store.update('a', 1, { name: '日常豆沙', notes: '</script><img src=x>', tags: ['通勤'] });
  assert.equal(saved.revision, 2);
  const reopened = createStore({ root, file, snapshotFile });
  assert.equal(reopened.get('a').name, '日常豆沙');
  assert.equal(reopened.get('a').kind, 'reference');
  assert.deepEqual(reopened.get('a').original, { sample: true });
  assert.equal(JSON.parse(fs.readFileSync(file + '.bak')).records[0].name, '豆沙妆');
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(snapshotFile, 'utf8'), context);
  assert.equal(context.window.TEMPLATE_LIBRARY_SNAPSHOT.records[0].notes, '</script><img src=x>');
  assert.equal(fs.readFileSync(snapshotFile, 'utf8').includes('</script>'), false);
});

test('stale revisions and invalid or privileged updates cannot replace persisted data', t => {
  const { store, file } = fixture(t);
  store.update('a', 1, { description: '新简介' });
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => store.update('a', 1, { name: '覆盖' }), /已被修改/);
  for (const changes of [{ name: ' ' }, { type: 'other' }, { tags: ['x'.repeat(41)] }, { kind: 'published' }, { source: {} }, { name: ['bad'] }, { description: 3 }]) {
    assert.throws(() => store.update('a', 2, changes));
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
});

test('an empty persisted library stays empty after reopen and snapshot refresh',t=>{
  const {root,file,snapshotFile}=fixture(t);
  const data=JSON.parse(fs.readFileSync(file));data.records=[];
  fs.writeFileSync(file,JSON.stringify(data));
  const reopened=createStore({root,file,snapshotFile});reopened.refreshSnapshot();
  assert.equal(reopened.read().records.length,0);
  const context={window:{}};vm.runInNewContext(fs.readFileSync(snapshotFile,'utf8'),context);
  assert.equal(context.window.TEMPLATE_LIBRARY_SNAPSHOT.records.length,0);
});

test('the retired legacy importer cannot repopulate or overwrite the current library',()=>{
  const root=path.resolve(__dirname,'..');
  const file=path.join(root,'data/template-library/catalog.json');
  const before=fs.readFileSync(file,'utf8');
  const result=require('node:child_process').spawnSync(process.execPath,[path.join(root,'scripts/import-template-library.js')],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.match(result.stderr,/旧模板导入已永久停用/);
  assert.equal(fs.readFileSync(file,'utf8'),before);
});
