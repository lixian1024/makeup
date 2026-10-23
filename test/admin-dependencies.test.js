const test=require('node:test'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const sdkRequire=createRequire(require.resolve('../admin/node_modules/@cloudbase/node-sdk'));

test('SDK HTTP transport uses the patched Axios series and preserves request/response behavior',async()=>{
 const axios=sdkRequire('axios');
 assert.equal(axios.VERSION,'0.34.0');
 const requests=[];
 const client=axios.create({adapter:async config=>{
  requests.push(config);
  return {status:200,statusText:'OK',headers:{},config,data:'{"ok":true}'};
 }});
 assert.deepEqual((await client.get('https://cloudbase.example.test/meta',{timeout:200})).data,{ok:true});
 await client.post('https://cloudbase.example.test/data',{key:'value'});
 assert.equal(requests[0].timeout,200);
 assert.equal(requests[1].method,'post');
 assert.deepEqual(JSON.parse(requests[1].data),{key:'value'});
 await assert.rejects(client.get('https://cloudbase.example.test/error',{adapter:async()=>{throw new Error('isolated transport error');}}),/isolated transport error/);
});
