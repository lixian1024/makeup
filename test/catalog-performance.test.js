const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function service() {
  const requests = [];
  let now = 1000;
  const module = {exports:{}};
  const file = path.join(__dirname, '../miniprogram/services/beauty.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module, exports: module.exports, setTimeout, clearTimeout,
    Date: {now:()=>now},
    wx: {getDeviceInfo:()=>({platform:'ios'}),cloud:{callFunction:({data})=>
      new Promise((resolve,reject)=>requests.push({data,resolve,reject}))}},
    require: key => key === './auth' ? {currentUser:()=>null} :
      key === '../utils/config' ? {cloudEnvId:'test'} : require(path.resolve(path.dirname(file),key)),
  });
  return {api:module.exports, requests, advance:ms=>{now+=ms;},
    answer:(index,items)=>requests[index].resolve({result:{ok:true,data:{items,authoritative:true}}})};
}

test('concurrent catalog consumers share a request and recent tab visits reuse the public list', async()=>{
  const s=service();
  const home=s.api.catalog(), inspiration=s.api.catalog();
  s.requests.forEach((_,i)=>s.answer(i,[{id:'a',type:'hair'}]));
  const results=await Promise.all([home,inspiration]);
  assert.equal(s.requests.length,1);
  assert.equal(results[0].items[0].id,'a');
  const cached=s.api.catalog();
  s.requests.slice(1).forEach((_,i)=>s.answer(i+1,[{id:'a'}]));
  assert.equal((await cached).items[0].id,'a');
  assert.equal(s.requests.length,1);
});

test('expired catalog refreshes and an authoritative empty list removes old cards',async()=>{
  const s=service();
  const initial=s.api.catalog();s.answer(0,[{id:'a'}]);await initial;
  s.advance(16000);
  const refresh=s.api.catalog();
  assert.equal(s.requests.length,2);
  s.answer(1,[]);
  assert.equal((await refresh).items.length,0);
  const cached=s.api.catalog();
  s.requests.slice(2).forEach((_,i)=>s.answer(i+2,[]));
  assert.equal((await cached).items.length,0);
  assert.equal(s.requests.length,2);
});

test('a failed catalog request is not cached and a later visit can recover',async()=>{
  const s=service();const initial=s.api.catalog();s.requests[0].reject(new Error('offline'));
  assert.match((await initial).error,/offline/);
  const retry=s.api.catalog();assert.equal(s.requests.length,2);
  s.answer(1,[{id:'recovered'}]);
  assert.equal((await retry).items[0].id,'recovered');
});
