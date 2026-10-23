const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStore, selectRecords } = require('./template-library-store');

function createHandler({ root = path.resolve(__dirname,'..'), store = createStore({root}), publication = null, pricing = null } = {}) {
  const ui = new Map([
    ['/', 'prototype_v4/小美妆主 运营后台.dc.html'],
    ['/prototype_v4/小美妆主 运营后台.dc.html', 'prototype_v4/小美妆主 运营后台.dc.html'],
    ...['template-library.js','template-library.css','template-library-data.js','template-library-model.js'].flatMap(n => [['/prototype_v4/' + n, 'prototype_v4/' + n],['/' + n,'prototype_v4/' + n]])
  ]);
  const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml' };
  return async function handler(req,res) {
    const send = (status,data,type='application/json; charset=utf-8') => {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"});
      res.end(req.method === 'HEAD' ? '' : Buffer.isBuffer(data) ? data : type.startsWith('application/json') ? JSON.stringify(data) : data);
    };
    try {
      const host = req.headers.host || '';
      if (!/^(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(host)) return send(403,{error:'仅支持本机访问'});
      const url = new URL(req.url,'http://' + host);
      const pathname = decodeURIComponent(url.pathname);
      if (req.headers.origin && req.headers.origin !== 'http://' + host) return send(403,{error:'禁止跨站访问本地模板资料'});
      if (['PATCH','POST'].includes(req.method)) {
        if (req.headers.origin !== 'http://' + host || req.headers['x-template-library'] !== 'local-admin') return send(403,{error:'请从本地后台保存修改'});
        if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(415,{error:'仅接受 JSON 资料'});
        const pricingCheck=pathname.match(/^\/api\/service-pricing\/operations\/([0-9a-f-]{36})\/check$/i);
        if(pricingCheck&&req.method==='POST'&&pricing){const result=await pricing.check(pricingCheck[1]);return send(result.pending?202:200,result);}
        const operation = pathname.match(/^\/api\/sync-operations\/([0-9a-f-]{36})\/check$/i);
        if (operation && req.method === 'POST' && publication) {
          const result=await publication.check(operation[1]);
          return send(result.pending?202:200,result);
        }
        const match = pathname.match(/^\/api\/templates\/([a-zA-Z0-9_-]+)$/);
        const pricingWrite=pathname==='/api/service-pricing'&&pricing;
        if ((!match&&!pricingWrite) || req.method !== 'PATCH') return send(404,{error:'接口不存在'});
        let text = '';
        for await (const chunk of req) {
          text += chunk;
          if (Buffer.byteLength(text) > 96 * 1024) return send(413,{error:'资料过大，请缩短内容'});
        }
        let body;
        try { body = JSON.parse(text); } catch (_) { return send(400,{error:'JSON 格式不正确'}); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400,{error:'资料格式不正确'});
        if(pricingWrite){const result=await pricing.update(body);return send(result.pending?202:200,result);}
        if(publication){const result=await publication.update(match[1],body);return send(result.pending?202:200,result.pending?result:{...result.record,syncWarning:result.warning});}
        return send(200,store.update(match[1],body.revision,body.changes));
      }
      if (!['GET','HEAD'].includes(req.method)) return send(405,{error:'该操作暂未开放'});
      if(pathname==='/api/service-pricing'&&pricing)return send(200,await pricing.get());
      if (pathname === '/api/catalog') return send(200,publication ? await publication.catalog() : store.read());
      if (pathname === '/api/templates') return send(200,{items:selectRecords((publication ? await publication.catalog() : store.read()).records,Object.fromEntries(url.searchParams))});
      const detail = pathname.match(/^\/api\/templates\/([a-zA-Z0-9_-]+)$/);
      if (detail) return send(200,publication ? await publication.get(detail[1]) : store.get(detail[1]));
      let file = ui.get(pathname);
      if (pathname.startsWith('/files/')) {
        const candidate = pathname.slice('/files/'.length);
        const catalog = store.read();
        const allowed = new Set([...catalog.records.flatMap(r => [...(r.assets || []),...(r.thumbnail ? [r.thumbnail] : [])].map(a => a.path)),...(catalog.materials || []).map(a => a.path)]);
        if (allowed.has(candidate) && !candidate.includes('\\') && !candidate.includes('\0') && path.posix.normalize(candidate) === candidate && !candidate.startsWith('../')) file = candidate;
      }
      if (!file) return send(404,{error:'文件不存在或未登记'});
      const absolute = path.resolve(root,file);
      const realRoot = fs.realpathSync(root) + path.sep;
      const real = fs.realpathSync(absolute);
      if (!real.startsWith(realRoot) || !fs.statSync(real).isFile()) return send(404,{error:'文件不可访问'});
      return send(200,fs.readFileSync(real),mime[path.extname(real)] || 'application/octet-stream');
    } catch (error) {
      const status = error.status || (error.code === 'ENOENT' ? 404 : error instanceof URIError ? 400 : 500);
      return send(status,{error:status === 500 ? '读取或保存失败，请检查本地资料文件；未切换到演示数据' : error.message});
    }
  };
}

if (require.main === module) {
  const root = path.resolve(__dirname,'..');
  const store = createStore({root});
  store.refreshSnapshot();
  const port = Number(process.env.TEMPLATE_LIBRARY_PORT || 8767);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('端口须在 1024—65535 之间');
  const {createCloudBridge}=require('./template-cloud-bridge');
  const {createPublicationService}=require('./template-publication-service');
  const cloud=createCloudBridge();
  const publication=createPublicationService({root,store,cloud});
  const pricing=require('./service-pricing-service').createPricingService({root,cloud});
  const server = http.createServer(createHandler({root,store,publication,pricing}));
  server.on('error',error => { console.error('本地后台启动失败：' + error.message); process.exitCode=1; });
  server.listen(port,'127.0.0.1',() => {
    console.log(`小美妆主模板库：http://127.0.0.1:${port}/`);
    console.log('本地资料：data/template-library/catalog.json；仅本机访问；上下架和价格经官方开发工具同步云端，不调用生成模型。');
  });
}
module.exports = { createHandler };
