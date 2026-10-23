// Isolated acceptance harness only. Not included by the production package allowlist.
const http=require('node:http');
const {fixture}=require('./admin-fixture');
const {createOnlineHandler}=require('../../admin/http-handler');
(async()=>{
 const f=await fixture({origin:'http://127.0.0.1:8771'});
 // Replace only the signed asset URL with a local synthetic illustration for browser tests.
 f.templates.asset=async()=>({url:'http://127.0.0.1:8771/fixture-standard.svg'});
 const handler=createOnlineHandler(f);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480" viewBox="0 0 360 480"><rect width="360" height="480" fill="#e9e8df"/><circle cx="180" cy="180" r="70" fill="#a4ae91"/><path d="M70 390 Q70 260 180 260 Q290 260 290 390" fill="#78886b"/><text x="180" y="445" text-anchor="middle" font-size="20" fill="#40533b">ISOLATED TEST ASSET</text></svg>';
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/fixture-standard.svg'){
   try{await f.auth.authenticate(require('../../admin/http-security').token(req,f.config));res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'});res.end(svg);}catch{res.writeHead(401);res.end();}return;
  }
  return handler(req,res);
 });
 server.listen(8771,'127.0.0.1',()=>console.log('Isolated acceptance server http://127.0.0.1:8771 — no cloud connection, production writes or real administrator.'));
})().catch(()=>{console.error('Isolated acceptance setup failed');process.exitCode=1;});
