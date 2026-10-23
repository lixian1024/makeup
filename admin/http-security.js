'use strict';
const {isIP}=require('node:net'),{fail}=require('./validation');
const normalize=s=>String(s||'').replace(/^::ffff:/,'');
function getClientAddress(req,trusted=[]){
 const peer=normalize(req.socket?.remoteAddress),allowed=new Set(trusted.map(normalize));
 if(!allowed.has(peer))return peer||'unknown';
 const raw=req.headers['x-forwarded-for'];if(typeof raw!=='string')return peer;
 const chain=raw.split(',').map(x=>normalize(x.trim()));if(chain.length>20||chain.some(x=>!isIP(x)))return peer;
 let current=peer;for(let i=chain.length-1;i>=0&&allowed.has(current);i--)current=chain[i];return current;
}
function cookieName(config){return config.mode==='production'?'__Host-makeup-admin':'makeup-admin-dev';}
function cookie(config,token,clear=false){return `${cookieName(config)}=${clear?'':token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear?0:8*3600}${config.mode==='production'?'; Secure':''}`;}
function token(req,config){const values=String(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName(config)+'='));return values.length===1?values[0].slice(cookieName(config).length+1):'';}
async function jsonBody(req,max=96*1024){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail('仅接受 JSON 请求',415);
 let size=0,chunks=[];for await(const chunk of req){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=b.length;if(size>max)fail('请求内容过大',413);chunks.push(b);}
 try{const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}catch{fail('JSON 格式不正确',400);}
}
module.exports={getClientAddress,cookie,cookieName,token,jsonBody};
