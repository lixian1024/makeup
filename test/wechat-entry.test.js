const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function authFixture() {
  const storage = new Map(), requests = [];
  const ctx = {module:{exports:{}}, wx:{getStorageSync:k=>storage.get(k), setStorageSync:(k,v)=>storage.set(k,v), removeStorageSync:k=>storage.delete(k)},
    require:()=>({call:(action,data)=>new Promise((resolve,reject)=>requests.push({action,data,resolve,reject}))})};
  vm.runInNewContext(fs.readFileSync('miniprogram/services/auth.js','utf8'),ctx);
  return {auth:ctx.module.exports,storage,requests};
}
test('late session restore cannot erase a newly completed WeChat login', async()=>{
  const {auth,requests}=authFixture();
  const restore=auth.restoreSession(), login=auth.login('phone-code');
  requests[1].resolve({user:{openid:'alice',status:'active',phoneVerified:true}}); await login;
  requests[0].resolve({authenticated:false,user:null}); await restore;
  assert.equal(auth.currentUser().openid,'alice');
});
test('late login response cannot undo an explicit logout',async()=>{
  const {auth,requests}=authFixture();const pending=auth.login('phone-code');auth.logout();
  requests[0].resolve({user:{openid:'alice',status:'active',phoneVerified:true}});await pending;
  assert.equal(auth.isLoggedIn(),false);
});
test('login rejects a malformed or disabled user rather than persisting an authenticated session',async()=>{
  for(const user of [null,{status:'active'},{openid:'alice',status:'active'},{openid:'alice',status:'disabled'}]){
    const {auth,requests}=authFixture();const pending=auth.login('phone-code');requests[0].resolve({user});
    await assert.rejects(pending);assert.equal(auth.isLoggedIn(),false);
  }
});
test('unverified cached accounts do not bypass phone login or survive session restore',async()=>{
 const {auth,storage,requests}=authFixture();storage.set('userSession',{authenticated:true,user:{openid:'alice',status:'active'}});
 assert.equal(auth.isLoggedIn(),false);const pending=auth.restoreSession();requests[0].resolve({authenticated:true,user:{openid:'alice',status:'active'}});
 assert.equal((await pending).authenticated,false);assert.equal(auth.currentUser(),null);
 await assert.rejects(auth.login(),/手机号/);assert.equal(requests.length,1);
 const login=auth.login('phone-code');assert.equal(requests[1].data.phoneCode,'phone-code');assert.equal(requests[1].data.agreed,true);assert.equal(requests[1].data.nickname,undefined);
 requests[1].resolve({user:{openid:'alice',status:'active',phoneVerified:true}});await login;assert.equal(auth.isLoggedIn(),true);
});
test('nickname cache update belongs to the active account and cannot be undone by an older restore',async()=>{
 const {auth,storage,requests}=authFixture();storage.set('userSession',{authenticated:true,user:{openid:'alice',status:'active',phoneVerified:true,nickname:'old'}});
 const pending=auth.restoreSession();assert.equal(auth.updateNickname('新昵称','alice'),true);
 requests[0].resolve({authenticated:true,user:{openid:'alice',status:'active',phoneVerified:true,nickname:'old'}});await pending;
 assert.equal(auth.currentUser().nickname,'新昵称');assert.equal(auth.updateNickname('另一个用户','bob'),false);
 auth.logout();assert.equal(auth.updateNickname('迟到回复','alice'),false);assert.equal(auth.currentUser(),null);
});
test('first valid invitation survives later links and is sent with registration',async()=>{
 const {auth,requests,storage}=authFixture();
 auth.captureInvite('invalid');auth.captureInvite('a'.repeat(24));auth.captureInvite('b'.repeat(24));
 const pending=auth.login('phone-code');
 assert.equal(requests[0].data.inviteCode,'a'.repeat(24));
 requests[0].resolve({user:{openid:'new',status:'active',phoneVerified:true}});await pending;
 assert.equal(storage.has('beautyInviteCode'),false);
 auth.captureInvite('b'.repeat(24));assert.equal(storage.has('beautyInviteCode'),false);
});
function loadPage(name) {
  let spec; const calls=[];
  const native={showShareMenu:o=>calls.push(o),getStorageSync:()=>'',setStorageSync(){},setNavigationBarTitle(){}};
  const filename=path.resolve('miniprogram/pages',name,name+'.js');
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{Page:s=>spec=s,wx:native,
    require:key=>key.endsWith('/beauty')?{}:key.endsWith('/auth')?{}:require(path.resolve(path.dirname(filename),key)),
    getApp:()=>({globalData:{}}),setTimeout,clearTimeout});
  return {p:{...spec,data:structuredClone(spec.data),setData(v){Object.assign(this.data,v);}},calls};
}
test('every page registers friend and timeline sharing, with a public thumbnail and no private identifiers',async()=>{
  for(const route of JSON.parse(fs.readFileSync('miniprogram/app.json')).pages){
    const name=route.split('/')[1],{p,calls}=loadPage(name);
    assert.equal(typeof p.onShareAppMessage,'function',name);assert.equal(typeof p.onShareTimeline,'function',name);
    await p.onLoad({sharePreview:'1',id:'private-task',taskId:'private-task',view:'orders'});await p.onShow();
    assert.ok(calls.length,name);assert.equal(p.data.sharePreview,true);
    const friend=p.onShareAppMessage(),timeline=p.onShareTimeline();
    assert.equal(friend.path,'/pages/index/index');assert.equal(timeline.query,'sharePreview=1');
    assert.ok(friend.imageUrl.startsWith('/assets/'));assert.ok(timeline.imageUrl.startsWith('/assets/'));
    assert.ok(!JSON.stringify({friend,timeline}).includes('private-task'));
    const wxml=fs.readFileSync('miniprogram/'+route+'.wxml','utf8');assert.match(wxml,/sharePreview/);
  }
});
test('published template shares its public detail, while draft preview falls back to home',()=>{
  const {p}=loadPage('template');p.id='m1';p.data.item={id:'m1',name:'自然妆',sample:false};
  assert.equal(p.onShareAppMessage().path,'/pages/template/template?id=m1');
  p.data.item.sample=true;assert.equal(p.onShareAppMessage().path,'/pages/index/index');
});
