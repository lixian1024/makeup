'use strict';
const crypto=require('node:crypto'),{verifyPassword}=require('./password');
const fail=(message,status)=>{throw Object.assign(new Error(message),{status,expose:true});};
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const safeEqual=(a,b)=>typeof a==='string'&&typeof b==='string'&&crypto.timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
const WINDOW=15*60*1000,SESSION=8*60*60*1000;
function createAuthService({repo,config,now=Date.now,randomBytes=crypto.randomBytes}){
 const C=config.collections,version=digest(config.username+'\0'+config.passwordHash);
 const publicSession=s=>({username:s.username,csrfToken:s.csrfToken,expiresAt:s.expiresAt});
 async function authenticate(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))fail('请重新登录管理后台',401);
  const s=await repo.get(C.sessions,digest(token));
  if(!s||s.revoked||s.expiresAt<=now()||s.version!==version||s.username!==config.username)fail('请重新登录管理后台',401);
  return publicSession(s);
 }
 return {
  async login({username,password,address}){
   const instant=now(),keys=['account:'+digest(config.username),'source:'+digest(String(address||'unknown'))];
   await repo.transaction(async tx=>{
    const rows=await Promise.all(keys.map(k=>tx.get(C.limits,k)));
    const counters=rows.map(r=>r&&r.expiresAt>instant?r:{attempts:0,expiresAt:instant+WINDOW});
    if(counters.some(r=>r.attempts>=5))fail('登录尝试过多，请在 15 分钟后重试',429);
    for(let i=0;i<keys.length;i++)await tx.set(C.limits,keys[i],{...counters[i],attempts:counters[i].attempts+1});
   });
   const correct=await verifyPassword(password,config.passwordHash);
   if(!correct||!safeEqual(username,config.username))fail('账号或密码不正确',401);
   const token=randomBytes(32).toString('hex'),s={username:config.username,csrfToken:randomBytes(32).toString('hex'),issuedAt:now(),expiresAt:now()+SESSION,version,revoked:false};
   await repo.transaction(async tx=>{
    await tx.set(C.sessions,digest(token),s);
    // Successful authentication clears failed attempts for this account and source.
    for(const k of keys)await tx.remove(C.limits,k);
   });
   return {token,session:publicSession(s)};
  },authenticate,
  async logout(token,csrf){const s=await authenticate(token);if(!safeEqual(s.csrfToken,csrf))fail('会话校验失败，请刷新后重试',403);await repo.transaction(tx=>tx.remove(C.sessions,digest(token)));},
 };
}
module.exports={createAuthService,safeEqual,digest};
