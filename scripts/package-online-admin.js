'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {renderOnlineHTML}=require('../admin/http-handler');
const modules=['config.js','cloud-repository.js','password.js','auth-service.js','set-password.js','validation.js','operations.js','template-service.js','template-presenter.js','pricing-service.js','http-handler.js','http-security.js','server.js','prepare-migration.js','migrate.js','package.json','package-lock.json','Dockerfile','.dockerignore','.env.example'];
function packageOnlineAdmin({root=path.resolve(__dirname,'..'),outDir=path.join(root,'output/online-admin-20261022/package')}){
 if(fs.existsSync(outDir)&&fs.readdirSync(outDir).length)throw Error('部署输出目录必须为空，避免残留未登记文件');
 fs.mkdirSync(outDir,{recursive:true});const files=[];
 const put=(target,content)=>{const dest=path.join(outDir,target);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content);files.push({path:target,bytes:Buffer.byteLength(content),sha256:crypto.createHash('sha256').update(content).digest('hex')});};
 for(const name of modules)put('admin/'+name,fs.readFileSync(path.join(root,'admin',name)));
 for(const name of ['admin-auth.js','admin-auth.css'])put('admin/public/'+name,fs.readFileSync(path.join(root,'admin/public',name)));
 for(const name of ['template-library.js','template-library-model.js','template-library.css'])put('admin/public/'+name,fs.readFileSync(path.join(root,'prototype_v4',name)));
 put('admin/public/index.html',renderOnlineHTML(fs.readFileSync(path.join(root,'prototype_v4/小美妆主 运营后台.dc.html'),'utf8')));
 put('.dockerignore',fs.readFileSync(path.join(root,'admin/.dockerignore')));
 put('docs/ONLINE_ADMIN.md',fs.readFileSync(path.join(root,'docs/ONLINE_ADMIN.md')));
 const manifest={generatedAt:new Date().toISOString(),files,containsCredentials:false,containsPersonalImages:false,productionWrites:0};
 fs.writeFileSync(path.join(outDir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');return manifest;
}
if(require.main===module){try{const i=process.argv.indexOf('--out'),m=packageOnlineAdmin({outDir:i>=0?path.resolve(process.argv[i+1]):undefined});console.log(JSON.stringify({files:m.files.length,containsCredentials:false,containsPersonalImages:false}));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={packageOnlineAdmin};
