const fs = require('node:fs');
const path = require('node:path');
const { selectRecords } = require('../prototype_v4/template-library-model');

const {fail,validateChanges}=require('../admin/validation');

function snapshotSource(data) {
  return '// 由 data/template-library/catalog.json 生成的只读快照。请通过本地后台保存修改。\nwindow.TEMPLATE_LIBRARY_SNAPSHOT = ' + JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';\n';
}

function createStore({ root = path.resolve(__dirname, '..'), file = path.join(root, 'data/template-library/catalog.json'), snapshotFile = path.join(root, 'prototype_v4/template-library-data.js') } = {}) {
  function read() {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.schemaVersion !== 1 || !Array.isArray(data.records) || new Set(data.records.map(r => r.id)).size !== data.records.length) fail('模板资料格式有误，请检查存储文件', 500);
    return data;
  }
  function get(id) {
    const record = read().records.find(r => r.id === id);
    if (!record) fail('模板不存在', 404);
    return record;
  }
  function refreshSnapshot() {
    fs.writeFileSync(snapshotFile + '.tmp', snapshotSource(read()), { mode: 0o600 });
    fs.renameSync(snapshotFile + '.tmp', snapshotFile);
  }
  function update(id, revision, changes) {
    const data = read();
    const index = data.records.findIndex(r => r.id === id);
    if (index < 0) fail('模板不存在', 404);
    const record = data.records[index];
    if (!Number.isInteger(revision) || revision !== record.revision) fail('资料已被修改，请刷新后再保存，避免覆盖其他修改', 409);
    const clean = validateChanges(changes);
    const now = new Date().toISOString();
    data.records[index] = { ...record, ...clean, revision: record.revision + 1, updatedAt: now };
    data.revision += 1;
    data.updatedAt = now;
    const json = JSON.stringify(data, null, 2) + '\n';
    fs.writeFileSync(file + '.tmp', json, { mode: 0o600 });
    fs.writeFileSync(snapshotFile + '.tmp', snapshotSource(data), { mode: 0o600 });
    fs.copyFileSync(file, file + '.bak');
    fs.renameSync(file + '.tmp', file);
    fs.renameSync(snapshotFile + '.tmp', snapshotFile);
    return data.records[index];
  }
  function prepare(id, revision, changes) {
    const record=get(id);
    if (!Number.isInteger(revision) || revision !== record.revision) fail('资料已被修改，请刷新后再保存',409);
    return validateChanges(changes,true);
  }
  function commitSynced(id, changes, remote, verifiedAt) {
    const data=read(), index=data.records.findIndex(r=>r.id===id);
    if(index<0) fail('模板不存在',404);
    const {cost,status,...local}=changes;
    const publicKeys=['name','type','category','description','tags','requirements'];
    const fields=Object.fromEntries(publicKeys.filter(k=>remote[k]!==undefined).map(k=>[k,remote[k]]));
    data.records[index]={...data.records[index],...local,...fields,
      revision:data.records[index].revision+1,updatedAt:verifiedAt,
      publication:{id,environment:'cloud1-4g75ul4l969bdf97',status:remote.status,cost:remote.cost,version:remote.version,verifiedAt}};
    data.revision++;data.updatedAt=verifiedAt;
    data.publication={...data.publication,status:'verified',count:data.records.filter(r=>r.publication?.status==='published').length,cost:null,verifiedAt};
    fs.copyFileSync(file,file+'.bak');
    fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2)+'\n',{mode:0o600});fs.renameSync(file+'.tmp',file);refreshSnapshot();
    return data.records[index];
  }
  return { read, get, update, prepare, commitSynced, refreshSnapshot, file };

}

module.exports = { createStore, selectRecords, snapshotSource, validateChanges };
