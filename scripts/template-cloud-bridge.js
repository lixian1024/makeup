const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const runFile=promisify(execFile);
const APPID='wxf4c28b525bc9c715',ENV='cloud1-4g75ul4l969bdf97';
const problem=message=>Object.assign(new Error(message),{status:503});
const notExecuted=message=>Object.assign(problem(message),{notExecuted:true});
function rowsFrom(value){
 if(typeof value==='string'){try{return rowsFrom(JSON.parse(value));}catch(_){return null;}}
 if(Array.isArray(value)){
  if(!value.length)return [];
  const parsed=value.map(v=>{if(typeof v==='string'){try{return JSON.parse(v);}catch(_){}}return v;});
  if(parsed.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&(typeof r.id==='string'||typeof r._id==='string')))return parsed.map(r=>({...r,id:r.id||r._id}));
 }
 if(value&&typeof value==='object')for(const key of ['records','documents','rows','items','data','Data','result'])if(Object.hasOwn(value,key)){const found=rowsFrom(value[key]);if(found)return found;}
 return null;
}
function createCloudBridge({execute=runFile,binary='/usr/local/bin/wechatide'}={}){
 async function call(tool,parameters){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'beauty-admin-'));fs.chmodSync(dir,0o700);
  const args=['-c','Codex',tool];
  try{
   for(const [key,value] of Object.entries(parameters)){
    const flag='--'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
    if(value&&typeof value==='object'){const file=path.join(dir,key+'.json');fs.writeFileSync(file,JSON.stringify(value),{mode:0o600});args.push(flag+'-file',file);}
    else args.push(flag,String(value));
   }
   let output;try{output=await execute(binary,args,{timeout:45000,maxBuffer:4*1024*1024,windowsHide:true});}catch(_){throw problem('开发者工具连接失败或请求超时，请确认工具已登录并检查同步结果');}
   let envelope;try{envelope=JSON.parse(output.stdout.trim());}catch(_){throw problem('开发者工具返回格式异常，请检查同步结果');}
   if(envelope.ok===false)throw notExecuted('开发者工具未完成操作，请检查登录与授权状态');
   const result=envelope.result??envelope;
   if(result.status==='pending'&&result.taskType==='auth')throw notExecuted('请先在微信开发者工具确认 Codex 连接授权，再刷新资料');
   if(tool!=='polling_task_result'&&(result.success===false||result.status==='failed'))throw notExecuted('云端操作失败，请刷新资料后重试');
   return result;
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 const common={appid:APPID,env:ENV,collectionName:'v3_templates'};
 const pricingTarget={appid:APPID,env:ENV,collectionName:'v3_settings'};
 async function get(id){const rows=rowsFrom(await call('cloud_db_read_doc',{...common,query:{_id:id},limit:1}));if(!rows)throw problem('无法核对云端模板，请刷新后重试');return rows[0]||null;}
 return {
  get,
  async getPricing(){const rows=rowsFrom(await call('cloud_db_read_doc',{...pricingTarget,query:{_id:'service-pricing'},limit:1}));if(!rows)throw problem('无法读取云端服务定价');return rows[0]||null;},
  async updatePricing(version,fields){
   const r=await call('cloud_db_write_doc',version===0
    ? {...pricingTarget,action:'insert',documents:[{_id:'service-pricing',...fields,version:1}]}
    : {...pricingTarget,action:'update',query:{_id:'service-pricing',version},update:{$set:fields,$inc:{version:1}}});
   if(r.status==='pending')return {status:'pending',taskId:r.taskId};
   return {matched:r.matchedCount??r.MatchedNum??r.insertedCount};
  },
  async list(){let all=[],offset=0;while(true){const result=await call('cloud_db_read_doc',{...common,projection:{id:1,status:1,cost:1,version:1,name:1,type:1,category:1,description:1,tags:1,requirements:1},limit:100,offset});const rows=rowsFrom(result);if(!rows)throw problem('无法读取云端模板列表');all.push(...rows);if(rows.length<100)break;offset+=100;if(offset>10000)throw problem('模板数量超出当前后台范围');}return all;},
  async update(id,version,fields){
   const r=await call('cloud_db_write_doc',{...common,action:'update',query:{_id:id,id,version},update:{$set:fields,$inc:{version:1}}});
   if(r.status==='pending')return {status:'pending',taskId:r.taskId};
   return {matched:r.MatchedNum??r.matchedCount??r.matched??r.updated??r.data?.MatchedNum};
  },
  async poll(taskId){return call('polling_task_result',{taskId});},
 };
}
module.exports={createCloudBridge,rowsFrom};
