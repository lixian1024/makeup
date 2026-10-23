const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const appid='wxf4c28b525bc9c715';
function backend(){
 const rows=new Map(),requests=[];let phone={phone_info:{phoneNumber:'13800138000',purePhoneNumber:'13800138000',countryCode:'86',watermark:{appid}}};
 const db={serverDate:()=>new Date(),collection:c=>({doc:id=>({get:async()=>({data:structuredClone(rows.get(c+'/'+id)||null)}),set:async({data})=>rows.set(c+'/'+id,structuredClone(data)),update:async({data})=>rows.set(c+'/'+id,{...rows.get(c+'/'+id),...data})})}),runTransaction:fn=>fn(db)};
 const cloud={init(){},database:()=>db,getWXContext:()=>({OPENID:'alice',APPID:appid}),openapi:options=>{assert.equal(options.convertCase,false);return {phonenumber:{getPhoneNumber:async p=>{requests.push(p);if(phone instanceof Error)throw phone;return phone;}}};}};
 const file=path.resolve('cloudfunctions/appData/index.js'),exports={};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{exports,console:{error(){}},require:k=>k==='wx-server-sdk'?cloud:require(path.resolve(path.dirname(file),k))});
 return {rows,requests,call:e=>exports.main(e),phone:v=>{phone=v;}};
}
test('nickname, raw phone and missing consent cannot create a logged-in account',async()=>{
 const f=backend();
 for(const e of [{nickname:'小美',phoneNumber:'13800138000'},{phoneCode:'one-use-code'},{agreed:true}]){
  const r=await f.call({action:'login',...e});assert.equal(r.ok,false);assert.equal(f.rows.size,0);
 }
 assert.equal(f.requests.length,0);
});
test('phone authorization is exchanged server-side and public responses never contain the full phone',async()=>{
 const f=backend();const r=await f.call({action:'login',phoneCode:'one-use-code',agreed:true,phoneNumber:'13999999999',nickname:'forged'});
 assert.equal(r.ok,true,r.error);assert.equal(f.requests[0].code,'one-use-code');assert.equal(f.requests[0].openid,'alice');
 assert.equal(f.rows.get('users/alice').phoneNumber,'13800138000');assert.equal(r.data.user.phoneVerified,true);
 assert.equal(r.data.user.nickname,'小美');assert.ok(!JSON.stringify(r).includes('13800138000'));
 const s=await f.call({action:'session'});assert.equal(s.data.authenticated,true);assert.ok(!JSON.stringify(s).includes('13800138000'));
});
test('invalid code, failed exchange and wrong-app phone data never bind a phone',async()=>{
 for(const phone of [new Error('invalid code secret'),{errcode:40029},{phone_info:{purePhoneNumber:'13800138000',countryCode:'86',watermark:{appid:'other'}}}]){
  const f=backend();f.phone(phone);const r=await f.call({action:'login',phoneCode:'bad-code',agreed:true});
  assert.equal(r.ok,false);assert.equal(f.rows.size,0);assert.ok(!JSON.stringify(r).includes('secret'));
 }
});
test('old accounts must authorize once and retain nickname, wallet and prior account identity',async()=>{
 const f=backend();f.rows.set('users/alice',{openid:'alice',nickname:'已有昵称',status:'active',createdAt:1});f.rows.set('v3_wallets/alice',{available:345});
 assert.equal((await f.call({action:'session'})).data.authenticated,false);
 const r=await f.call({action:'login',phoneCode:'new-code',agreed:true});assert.equal(r.ok,true,r.error);assert.equal(r.data.user.openid,'alice');
 assert.equal(r.data.user.nickname,'已有昵称');assert.equal(f.rows.get('v3_wallets/alice').available,345);assert.equal(f.rows.get('users/alice').createdAt,1);
});
test('phone result casing and disabled accounts fail safely without changing the account',async()=>{
 const f=backend();f.phone({errCode:0,phoneInfo:{purePhoneNumber:'13800138000',countryCode:86,watermark:{appid}}});
 assert.equal((await f.call({action:'login',phoneCode:'code',agreed:true})).ok,true);
 f.rows.set('users/alice',{openid:'alice',nickname:'disabled',status:'disabled'});
 const r=await f.call({action:'login',phoneCode:'code2',agreed:true});assert.equal(r.ok,false);assert.equal(f.rows.get('users/alice').phoneVerified,undefined);
});
test('legacy hello becomes 小美 and explicitly edited nicknames survive phone login',async()=>{
 const f=backend();f.rows.set('users/alice',{openid:'alice',nickname:'hello',status:'active'});
 assert.equal((await f.call({action:'session'})).data.authenticated,false);
 assert.equal((await f.call({action:'login',phoneCode:'code',agreed:true})).data.user.nickname,'小美');
 assert.equal(f.rows.get('users/alice').nickname,'小美');
 f.rows.set('users/alice',{...f.rows.get('users/alice'),nickname:'hello',nicknameCustomized:true});
 assert.equal((await f.call({action:'login',phoneCode:'new-code',agreed:true})).data.user.nickname,'hello');
});
function loginPage(){
 let p;const calls=[];const file=path.resolve('miniprogram/pages/auth/auth.js');
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{Page:v=>{p=v;},wx:{removeStorageSync(){},switchTab(){calls.push('finished');}},getCurrentPages:()=>[],
 require:k=>k.endsWith('/auth')?{login:async code=>{calls.push(code);return {openid:'alice',status:'active',phoneVerified:true};}}:k.endsWith('/beauty')?{call:async()=>({profile:{}})}:require(path.resolve(path.dirname(file),k))});
 return {p:{...p,data:structuredClone(p.data),setData(v){Object.assign(this.data,v);}},calls};
}
test('phone login page does not log in on denial or without agreement',async()=>{
 const {p,calls}=loginPage();assert.equal(typeof p.onPhoneNumber,'function');
 await p.onPhoneNumber({detail:{code:'code',errMsg:'getPhoneNumber:ok'}});assert.equal(calls.length,0);
 p.data.agreed=true;await p.onPhoneNumber({detail:{errMsg:'getPhoneNumber:fail user deny'}});assert.equal(calls.length,0);assert.equal(p.data.busy,false);
 await p.onPhoneNumber({detail:{code:'code',errMsg:'getPhoneNumber:ok'}});assert.deepEqual(calls,['code','finished']);
});
