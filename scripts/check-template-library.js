const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {createStore,snapshotSource}=require('./template-library-store');
const root=path.resolve(__dirname,'..');
const data=createStore().read();
for(const r of data.records){
  if(!['hair','makeup','portrait'].includes(r.type)||!['reference','candidate'].includes(r.kind)||!r.source||!r.name||!Number.isInteger(r.revision))throw new Error('记录不完整：'+r.id);
  if(r.kind==='candidate'&&r.original.inputImageCount!==0)throw new Error('私人任务不能作为通用模板候选：'+r.id);
}
const assets=[...data.records.flatMap(r=>[...r.assets,...(r.thumbnail?[r.thumbnail]:[])]),...data.materials];
for(const asset of assets){
  const absolute=path.resolve(root,asset.path);
  if(!absolute.startsWith(root+path.sep))throw new Error('素材路径越界');
  const bytes=fs.readFileSync(absolute);
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new Error('素材已变化，请核对登记信息：'+asset.path);
}
if(fs.readFileSync(path.join(root,data.storage.snapshot),'utf8')!==snapshotSource(data))throw new Error('只读快照已过期，请运行 npm run templates:snapshot');
console.log('模板资料 '+data.records.length+' 条；登记素材引用 '+assets.length+' 项全部存在且校验一致；只读快照与资料文件一致。');
console.log('类型：'+['portrait','makeup','hair'].map(k=>k+' '+data.records.filter(r=>r.type===k).length).join(' / ')+(data.publication?'；上次云端核验已上架 '+data.publication.count+' 套。':'；云端未核验。'));
