const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Readable, Writable } = require('node:stream');
const { createStore } = require('../scripts/template-library-store');
const { createHandler } = require('../scripts/template-library-server');

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'makeup-api-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = path.join(root,'catalog.json');
  fs.mkdirSync(path.join(root,'prototype_v4'));
  fs.writeFileSync(path.join(root,'public.png'),'asset');
  fs.writeFileSync(path.join(root,'thumb.webp'),'small-preview');
  fs.writeFileSync(path.join(root,'.env'),'SECRET=do-not-serve');
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,revision:1,records:[{id:'a',revision:1,name:'发型 A',type:'hair',kind:'reference',category:'短发',description:'',tags:[],source:{group:'current'},thumbnail:{path:'thumb.webp'},assets:[{path:'public.png'}]}],materials:[]}));
  return createHandler({root,store:createStore({root,file,snapshotFile:path.join(root,'snapshot.js')})});
}

async function request(handler, url, method = 'GET', body, extra = {}) {
  const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
  Object.assign(req,{url,method,headers:{host:'127.0.0.1:8767','content-type':'application/json',origin:'http://127.0.0.1:8767','x-template-library':'local-admin',...extra}});
  let text = '';
  const res = new Writable({write(chunk,encoding,done){text+=chunk;done();}});
  res.headers = {};
  res.setHeader = (key,value) => res.headers[key.toLowerCase()] = value;
  res.writeHead = (status,headers) => {res.statusCode=status;for(const [k,v] of Object.entries(headers || {}))res.setHeader(k,v);};
  await handler(req,res);
  return {status:res.statusCode,text,headers:res.headers};
}

test('API lists stored references and returns detail, persisted edits and revision conflicts', async t => {
  const handler=setup(t);
  assert.equal(JSON.parse((await request(handler,'/api/templates?type=hair')).text).items[0].id,'a');
  assert.equal(JSON.parse((await request(handler,'/api/templates?type=makeup')).text).items.length,0);
  const result=await request(handler,'/api/templates/a','PATCH',{revision:1,changes:{name:'新发型'}});
  assert.equal(result.status,200);
  assert.equal(JSON.parse((await request(handler,'/api/templates/a')).text).name,'新发型');
  assert.equal((await request(handler,'/api/templates/a','PATCH',{revision:1,changes:{name:'覆盖'}})).status,409);
  assert.equal((await request(handler,'/api/templates/missing')).status,404);
});

test('server refuses cross-origin writes, unknown fields, arbitrary files and malformed bodies', async t => {
  const handler=setup(t);
  const update={revision:1,changes:{name:'覆盖'}};
  assert.equal((await request(handler,'/api/templates/a','PATCH',update,{origin:'https://example.com'})).status,403);
  assert.equal((await request(handler,'/api/templates/a','PATCH',update,{'x-template-library':''})).status,403);
  assert.equal((await request(handler,'/api/templates/a','PATCH',{revision:1,changes:{kind:'published'}})).status,400);
  assert.equal((await request(handler,'/.env')).status,404);
  assert.equal((await request(handler,'/files/.env')).status,404);
  assert.equal((await request(handler,'/files/%2e%2e%2f.env')).status,404);
  assert.equal((await request(handler,'/files/public.png')).text,'asset');
  assert.equal((await request(handler,'/api/templates/a','PATCH','bad-json-shape')).status,400);
  assert.equal(JSON.parse((await request(handler,'/api/templates/a')).text).name,'发型 A');
});

test('only registered lightweight previews can be served without exposing other local files',async t=>{
 const handler=setup(t);
 const result=await request(handler,'/files/thumb.webp');
 assert.equal(result.status,200);
 assert.equal(result.text,'small-preview');
 assert.equal(result.headers['content-type'],'image/webp');
 assert.equal((await request(handler,'/files/.env')).status,404);
 assert.equal((await request(handler,'/files/not-registered.webp')).status,404);
});
