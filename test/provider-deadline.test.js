const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const {createRequire} = require('node:module');
const {createProvider} = require('../cloudfunctions/beautyV3/provider');

test('storage deletion validates per-file status and accepts confirmed absence',async()=>{
 let response={fileList:[{fileID:'cloud://test/out',status:-1}]};
 const p=createProvider({deleteFile:async()=>response},{});
 await assert.rejects(p.remove('cloud://test/out'),/回收/);
 response={fileList:[]};await assert.rejects(p.remove('cloud://test/out'),/回收/);
 response={fileList:[{fileID:'cloud://test/out',status:0}]};await p.remove('cloud://test/out');
 response.fileList[0].status=-503003;await p.remove('cloud://test/out');
});

test('provider total deadline aborts a response even while heartbeat bytes arrive', async () => {
  const filename = path.resolve(__dirname, '../cloudfunctions/beautyV3/provider.js');
  const nativeRequire = createRequire(filename);
  let destroyed = false;
  const https = {request: (_url, _options, callback) => {
    const req = new EventEmitter(), res = new EventEmitter();
    res.statusCode = 200;
    let heartbeat, finish;
    req.write = () => {};
    req.destroy = error => {destroyed = true; clearInterval(heartbeat); clearTimeout(finish); req.emit('error', error);};
    req.end = () => {
      callback(res);
      heartbeat = setInterval(() => res.emit('data', Buffer.from(' ')), 5);
      finish = setTimeout(() => {clearInterval(heartbeat); res.emit('data', Buffer.from('{}')); res.emit('end');}, 150);
    };
    return req;
  }};
  const context = {module:{exports:{}},require: name => name === 'https' ? https : nativeRequire(name),URL,Buffer,setTimeout,clearTimeout};
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),context,{filename});
  await assert.rejects(context.module.exports.request('https://example.test', {}, 'synthetic-key', 30), /超时/);
  assert.equal(destroyed,true);
});
