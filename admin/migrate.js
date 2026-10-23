'use strict';
const fs=require('node:fs'),path=require('node:path');
const {prepareMigration,importMetadata}=require('./prepare-migration');
async function main(){
 const args=process.argv.slice(2),at=args.indexOf('--input'),file=path.resolve(at>=0?args[at+1]:'data/template-library/catalog.json');
 const prepared=prepareMigration(JSON.parse(fs.readFileSync(file,'utf8')));
 if(!args.includes('--apply')){const dir=path.resolve('output/online-admin-20261022');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'metadata-preview.json'),JSON.stringify(prepared,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(prepared.report));return;}
 // Only explicit --apply loads credentials and reaches a remote SDK.
 const config=require('./config').readConfig(),{createCloudApp,createCloudRepository}=require('./cloud-repository');const repo=createCloudRepository({app:createCloudApp(config)});
 console.log(JSON.stringify(await importMetadata({repo,collections:config.collections,records:prepared.records,apply:true})));
}
if(require.main===module)main().catch(e=>{console.error(e.expose?e.message:'迁移未完成，请核对配置及云端记录；不会修改模板状态或价格');process.exitCode=1;});
module.exports={main};
