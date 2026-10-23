'use strict';
const {isIP}=require('node:net');
const HASH=/^scrypt\$16384\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/;
function readConfig(env=process.env){
 const mode=env.NODE_ENV==='development'?'development':'production';
 let url;try{url=new URL(env.ADMIN_ORIGIN);}catch{throw Error('ADMIN_ORIGIN 必须配置为完整的后台来源地址');}
 if(url.origin!==env.ADMIN_ORIGIN||url.username||url.password)throw Error('ADMIN_ORIGIN 只能包含协议、主机和端口');
 if(mode==='production'&&url.protocol!=='https:')throw Error('正式环境必须使用 HTTPS');
 if(mode==='development'&&(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.protocol!=='http:'))throw Error('开发环境仅允许本机 HTTP 地址');
 if(!/^[A-Za-z0-9][A-Za-z0-9_.@-]{2,63}$/.test(env.ADMIN_USERNAME||''))throw Error('请配置 3—64 字符的 ADMIN_USERNAME');
 if(!HASH.test(env.ADMIN_PASSWORD_HASH||''))throw Error('请使用 admin:password 设置 ADMIN_PASSWORD_HASH');
 if(!/^[a-zA-Z0-9_-]{3,100}$/.test(env.ADMIN_CLOUDBASE_ENV||''))throw Error('请配置 ADMIN_CLOUDBASE_ENV');
 const port=Number(env.PORT||8770);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('PORT 须为 1024—65535 的整数');
 const trustedProxyIPs=(env.ADMIN_TRUSTED_PROXY_IPS||'').split(',').map(s=>s.trim()).filter(Boolean);if(trustedProxyIPs.some(ip=>!isIP(ip)))throw Error('可信代理必须是明确的 IP 地址');
 return {mode,origin:url.origin,allowedHost:url.host,host:mode==='production'?'0.0.0.0':'127.0.0.1',port,envId:env.ADMIN_CLOUDBASE_ENV,username:env.ADMIN_USERNAME,passwordHash:env.ADMIN_PASSWORD_HASH,trustedProxyIPs,collections:{templates:'v3_templates',settings:'v3_settings',metadata:'v3_admin_templates',sessions:'v3_admin_sessions',operations:'v3_admin_operations',limits:'v3_admin_login_limits'}};
}
module.exports={readConfig,HASH};
