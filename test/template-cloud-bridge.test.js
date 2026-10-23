const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createCloudBridge,rowsFrom}=require('../scripts/template-cloud-bridge');
test('official cloud bridge fixes app and collection, sends a single document CAS update, and removes temporary arguments',async()=>{
 let files=[];
 const bridge=createCloudBridge({execute:async(binary,args)=>{
  assert.equal(binary,'/usr/local/bin/wechatide');assert.equal(args[2],'cloud_db_write_doc');
  const arg=flag=>args[args.indexOf(flag)+1];
  assert.equal(arg('--appid'),'wxf4c28b525bc9c715');assert.equal(arg('--env'),'cloud1-4g75ul4l969bdf97');assert.equal(arg('--collection-name'),'v3_templates');assert.equal(arg('--action'),'update');
  files=[arg('--query-file'),arg('--update-file')];
  assert.deepEqual(JSON.parse(fs.readFileSync(files[0])),{_id:'hair1',id:'hair1',version:6});
  assert.deepEqual(JSON.parse(fs.readFileSync(files[1])),{$set:{status:'draft',cost:25},$inc:{version:1}});
  return {stdout:JSON.stringify({ok:true,result:{MatchedNum:1}})};
 }});
 assert.deepEqual(await bridge.update('hair1',6,{status:'draft',cost:25}),{matched:1});assert.ok(files.every(f=>!fs.existsSync(f)));
});
test('bridge reads document JSON without returning credential or command output to callers',async()=>{
 assert.deepEqual(rowsFrom({data:{documents:['{"_id":"a","version":1}']}}),[{_id:'a',id:'a',version:1}]);
 assert.equal(rowsFrom({secret:'unexpected'}),null);
 const bridge=createCloudBridge({execute:async()=>({stdout:JSON.stringify({ok:true,result:{success:true,status:'pending',taskType:'auth',taskId:'x'}})})});
 await assert.rejects(bridge.list(),/授权/);
});
test('failed confirmation tasks reach the service as terminal states instead of network errors',async()=>{
 const bridge=createCloudBridge({execute:async()=>({stdout:JSON.stringify({ok:true,result:{success:false,status:'failed',taskId:'known-task'}})})});
 assert.equal((await bridge.poll('known-task')).status,'failed');
});
test('pricing bridge only updates the fixed settings document with version conditions',async()=>{
 const bridge=createCloudBridge({execute:async(binary,args)=>{
  const arg=flag=>args[args.indexOf(flag)+1];
  assert.equal(arg('--collection-name'),'v3_settings');
  assert.deepEqual(JSON.parse(fs.readFileSync(arg('--query-file'))),{_id:'service-pricing',version:3});
  assert.deepEqual(JSON.parse(fs.readFileSync(arg('--update-file'))),{$set:{pricing:{diagnosis:60,problem:20},lastAdminOperationId:'test'},$inc:{version:1}});
  return {stdout:JSON.stringify({ok:true,result:{matchedCount:1}})};
 }});
 assert.deepEqual(await bridge.updatePricing(3,{pricing:{diagnosis:60,problem:20},lastAdminOperationId:'test'}),{matched:1});
});
