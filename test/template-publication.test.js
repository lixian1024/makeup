const test=require('node:test');
const assert=require('node:assert/strict');
const {createProvider}=require('../cloudfunctions/beautyV3/provider');
test('published catalog links use bounded batches and validate each stored image',async()=>{
 const batches=[];
 const p=createProvider({getTempFileURL:async({fileList})=>{batches.push(fileList);return {fileList:fileList.map(fileID=>({fileID,status:0,tempFileURL:'https://storage.example/'+encodeURIComponent(fileID)}))};}},{});
 const files=Array.from({length:115},(_,i)=>'cloud://env/template-'+i);
 const links=await p.urls([...files,files[0]]);
 assert.equal(links.size,115);
 assert.equal(batches.length,3);
 assert.ok(batches.every(b=>b.length<=50));
 assert.equal(links.get(files[114]),'https://storage.example/cloud%3A%2F%2Fenv%2Ftemplate-114');
 const broken=createProvider({getTempFileURL:async()=>({fileList:[{fileID:files[0],status:-1}]})},{});
 await assert.rejects(broken.urls([files[0]]),/图片不可用/);
});
