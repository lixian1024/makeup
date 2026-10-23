'use strict';
const fs=require('node:fs'),path=require('node:path');
const {safeEqual}=require('./auth-service'),{fail}=require('./validation');
const {getClientAddress,cookie,token,jsonBody}=require('./http-security');
function renderOnlineHTML(source){
 if(source.includes('data-admin-rendered="true"'))return source;
 return source.replace(/\s*<script\s+defer\s+src="\.\/template-library-data\.js"><\/script>/,'')
 .replace('</head>','  <link rel="stylesheet" href="/admin-auth.css">\n  <script defer src="/admin-config.js"></script>\n  <script defer src="/admin-auth.js"></script>\n</head>')
 .replace('<script defer src="./template-library.js"></script>','')
 .replace('</body>','<script defer src="/template-library.js"></script>\n</body>')
 .replace('<body>','<body class="admin-online" data-admin-rendered="true"><div id="admin-auth-root" role="region" aria-label="管理员登录"><p>正在核对登录状态…</p></div>');
}
function createOnlineHandler({config,auth,templates,pricing,publicDir=path.join(__dirname,'public')}){
 const commonDir=fs.existsSync(path.join(publicDir,'template-library.js'))?publicDir:path.resolve(__dirname,'../prototype_v4');
 const assets=new Map(['template-library.css','template-library-model.js','template-library.js'].map(n=>['/'+n,path.join(commonDir,n)]));
 for(const n of ['admin-auth.js','admin-auth.css'])assets.set('/'+n,path.join(publicDir,n));
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' https:; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",'Cross-Origin-Resource-Policy':'same-origin'};
 if(config.mode==='production')headers['Strict-Transport-Security']='max-age=31536000';
 return async function(req,res){
  const send=(status,data,type='application/json; charset=utf-8',extra={})=>{res.writeHead(status,{...headers,'Content-Type':type,...extra});res.end(req.method==='HEAD'?'':Buffer.isBuffer(data)?data:type.startsWith('application/json')?JSON.stringify(data):data);};
  try{
   if(req.headers.host!==config.allowedHost)fail('后台访问地址无效',403);
   let pathname;try{pathname=decodeURIComponent(new URL(req.url,config.origin).pathname);}catch{fail('地址格式不正确');}
   const writing=['POST','PATCH'].includes(req.method);
   if(!['GET','HEAD','POST','PATCH'].includes(req.method))return send(405,{error:'不支持此请求方法'});
   if(req.headers.origin&&req.headers.origin!==config.origin)fail('禁止跨站访问管理后台',403);
   if(writing&&req.headers.origin!==config.origin)fail('请求来源校验失败',403);
   if(pathname==='/healthz'&&['GET','HEAD'].includes(req.method))return send(200,{ok:true});
   if(pathname==='/api/auth/login'&&req.method==='POST'){
    const body=await jsonBody(req,4096),result=await auth.login({...body,address:getClientAddress(req,config.trustedProxyIPs)});
    return send(200,result.session,undefined,{'Set-Cookie':cookie(config,result.token)});
   }
   if(pathname.startsWith('/api/')){
    const t=token(req,config),session=await auth.authenticate(t);
    if(writing&&!safeEqual(req.headers['x-csrf-token'],session.csrfToken))fail('会话校验失败，请刷新后重试',403);
    if(pathname==='/api/auth/session'&&req.method==='GET')return send(200,session);
    if(pathname==='/api/auth/logout'&&req.method==='POST'){await jsonBody(req,1024);await auth.logout(t,req.headers['x-csrf-token']);return send(200,{ok:true},undefined,{'Set-Cookie':cookie(config,'',true)});}
    if(['GET','HEAD'].includes(req.method)){
     if(pathname==='/api/catalog')return send(200,await templates.catalog());
     if(pathname==='/api/templates'){const data=await templates.catalog();return send(200,{items:data.records});}
     if(pathname==='/api/service-pricing')return send(200,await pricing.get());
     const a=pathname.match(/^\/api\/templates\/([A-Za-z0-9_-]+)\/assets\/(cover|\d+)$/);
     if(a){const result=await templates.asset(a[1],a[2]==='cover'?'cover':Number(a[2]));return send(302,'','text/plain',{'Location':result.url});}
     const d=pathname.match(/^\/api\/templates\/([A-Za-z0-9_-]+)$/);if(d)return send(200,await templates.get(d[1]));
    }
    if(writing){
     const body=await jsonBody(req);let result;
     const d=pathname.match(/^\/api\/templates\/([A-Za-z0-9_-]+)$/),c=pathname.match(/^\/api\/sync-operations\/([a-f0-9-]+)\/check$/i),p=pathname.match(/^\/api\/service-pricing\/operations\/([a-f0-9-]+)\/check$/i);
     if(req.method==='PATCH'&&d){result=await templates.update(d[1],body,session);if(!result.pending)return send(200,result.record);}
     else if(req.method==='PATCH'&&pathname==='/api/service-pricing')result=await pricing.update(body,session);
     else if(req.method==='POST'&&c)result=await templates.check(c[1],session);
     else if(req.method==='POST'&&p)result=await pricing.check(p[1],session);
     if(result)return send(result.pending?202:200,result);
    }
    return send(404,{error:'接口不存在'});
   }
   if(!['GET','HEAD'].includes(req.method))return send(404,{error:'接口不存在'});
   if(pathname==='/admin-config.js')return send(200,'window.TEMPLATE_ADMIN_CONFIG='+JSON.stringify({authRequired:true,mode:config.mode})+';','text/javascript; charset=utf-8');
   if(pathname==='/'){
    const local=path.join(publicDir,'index.html'),source=fs.readFileSync(fs.existsSync(local)?local:path.join(commonDir,'小美妆主 运营后台.dc.html'),'utf8');
    return send(200,renderOnlineHTML(source),'text/html; charset=utf-8');
   }
   const file=assets.get(pathname);if(!file)return send(404,{error:'文件不存在'});
   return send(200,fs.readFileSync(file),pathname.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');
  }catch(error){const known=error.expose&&[400,401,403,404,409,413,415,429].includes(error.status);return send(known?error.status:503,{error:known?error.message:'云端服务暂时不可用，请稍后重试'});}
 };
}
module.exports={createOnlineHandler,renderOnlineHTML};
