'use strict';
const {scrypt,randomBytes,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(scrypt),{HASH}=require('./config');
const options={N:16384,r:8,p:1,maxmem:64*1024*1024};
const valid=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
async function hashPassword(password){
 if(!valid(password))throw Error('密码须为 12—128 字符');
 const salt=randomBytes(16).toString('hex');const key=await derive(password,Buffer.from(salt,'hex'),64,options);
 return 'scrypt$16384$8$1$'+salt+'$'+key.toString('hex');
}
async function verifyPassword(password,hash){
 if(!valid(password)||typeof hash!=='string'||!HASH.test(hash))return false;
 const parts=hash.split('$');const key=await derive(password,Buffer.from(parts[4],'hex'),64,options);
 return timingSafeEqual(key,Buffer.from(parts[5],'hex'));
}
module.exports={hashPassword,verifyPassword};
