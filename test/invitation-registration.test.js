const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function fixture(){
 const rows=new Map(),code='a'.repeat(24);let openid='new',chain=Promise.resolve();
 rows.set('v3_invite_codes/'+code,{openid:'inviter'});rows.set('users/inviter',{openid:'inviter',status:'active'});
 const db={serverDate:()=>new Date(1000000),collection:collection=>({doc:id=>({
  get:async()=>({data:structuredClone(rows.get(collection+'/'+id)||null)}),
  set:async({data})=>rows.set(collection+'/'+id,structuredClone(data)),
  update:async({data})=>rows.set(collection+'/'+id,{...rows.get(collection+'/'+id),...data}),
 })}),runTransaction(fn){const next=chain.then(()=>fn(db));chain=next.catch(()=>{});return next;}};
 const filename=path.resolve('cloudfunctions/appData/index.js'),exports={};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),{exports,console,require:key=>key==='wx-server-sdk'
  ? {init(){},database:()=>db,getWXContext:()=>({OPENID:openid,APPID:'wxf4c28b525bc9c715'}),openapi:()=>({phonenumber:{getPhoneNumber:async()=>({phone_info:{purePhoneNumber:'13800138000',countryCode:'86',watermark:{appid:'wxf4c28b525bc9c715'}}})}})}
  : require(path.resolve(path.dirname(filename),key))});
 return {rows,code,login:async(value=code)=>{const r=await exports.main({action:'login',phoneCode:'phone-code',agreed:true,inviteCode:value});assert.equal(r.ok,true,r.error);return r.data.user;},as:value=>{openid=value;}};
}
test('registration binds the inviter server-side once and existing users cannot change attribution',async()=>{
 const f=fixture();await Promise.all([f.login(),f.login('b'.repeat(24))]);
 assert.equal(f.rows.get('users/new').registrationInviteCode,f.code);
 await f.login('b'.repeat(24));assert.equal(f.rows.get('users/new').registrationInviteCode,f.code);
 f.rows.set('users/old',{openid:'old',status:'active'});f.as('old');await f.login();
 assert.equal(f.rows.get('users/old').registrationInviteCode,undefined);
});
test('unknown invitation codes cannot create a registration attribution',async()=>{
 const f=fixture();await f.login('b'.repeat(24));assert.equal(f.rows.get('users/new').registrationInviteCode,undefined);
});
