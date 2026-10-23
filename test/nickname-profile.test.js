const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function fixture(){
 let spec,user={openid:'alice'},finish;const calls=[],cache=[];
 const auth={currentUser:()=>user,updateNickname:(...args)=>cache.push(args)};
 const beauty={ensureLogin:()=>!!user,showError:e=>{throw e;},call:async(action,data)=>{
  calls.push({action,data});
  if(action==='account')return {user:{nickname:'小美'},profile:{nickname:'stale',preferences:[]}};
  return new Promise(resolve=>{finish=resolve;});
 }};
 const file=path.resolve('miniprogram/pages/center/center.js');
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{Page:p=>{spec=p;},wx:{setNavigationBarTitle(){},showToast(){}},
  require:k=>k.endsWith('/beauty')?beauty:k.endsWith('/auth')?auth:require(path.resolve(path.dirname(file),k))});
 const p={...spec,data:structuredClone(spec.data),setData(patch){for(const [k,v]of Object.entries(patch)){const parts=k.split('.');if(parts.length===2)this.data[parts[0]][parts[1]]=v;else this.data[k]=v;}}};
 p.onLoad({view:'profile'});
 return {p,calls,cache,logout:()=>{user=null;},finish:r=>finish(r)};
}
test('profile shows the canonical nickname and saving updates the current account cache',async()=>{
 const f=fixture();await f.p.onShow();assert.equal(f.p.data.profile.nickname,'小美');
 f.p.input({detail:{value:'新的小美'},currentTarget:{dataset:{key:'nickname'}}});
 const saved=f.p.saveProfile();assert.equal(f.calls.at(-1).data.profile.nickname,'新的小美');
 f.finish({profile:{nickname:'新的小美',preferences:[]},user:{nickname:'新的小美'}});await saved;
 assert.equal(f.p.data.saved,true);assert.deepEqual(f.cache,[['新的小美','alice']]);
});
test('an old profile save cannot update local identity after logout',async()=>{
 const f=fixture();await f.p.onShow();const saved=f.p.saveProfile();f.logout();
 f.finish({profile:{nickname:'迟到昵称'},user:{nickname:'迟到昵称'}});await saved;
 assert.equal(f.cache.length,0);assert.equal(f.p.data.saved,false);
});
test('a late mine account response cannot undo a newly saved nickname',async()=>{
 const storage=new Map([['userSession',{authenticated:true,user:{openid:'alice',status:'active',phoneVerified:true,nickname:'旧昵称'}}]]);
 const native={getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),removeStorageSync:k=>storage.delete(k)};
 const authModule={exports:{}};
 vm.runInNewContext(fs.readFileSync('miniprogram/services/auth.js','utf8'),{module:authModule,wx:native,require:()=>({})});
 const auth=authModule.exports;let spec,finish;
 const file=path.resolve('miniprogram/pages/mine/mine.js');
 const beauty={loggedIn:()=>auth.isLoggedIn(),call:()=>new Promise(resolve=>{finish=resolve;})};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{Page:p=>{spec=p;},wx:native,require:k=>k.endsWith('/auth')?auth:k.endsWith('/beauty')?beauty:require(path.resolve(path.dirname(file),k))});
 const p={...spec,data:structuredClone(spec.data),setData(v){Object.assign(this.data,v);}};
 const pending=p.onShow();auth.updateNickname('新昵称','alice');finish({user:{nickname:'旧昵称'},wallet:{available:100}});await pending;
 assert.equal(auth.currentUser().nickname,'新昵称');assert.equal(p.data.nickname,'新昵称');assert.equal(p.data.balance,100);
});
