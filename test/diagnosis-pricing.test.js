const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
async function settings(pricingJSON){
 const exports={};const context={exports,process:{env:{V3_PRICING_JSON:pricingJSON}},Date,console:{info(){},error(){}},require(name){
  if(name==='wx-server-sdk')return {init(){},DYNAMIC_CURRENT_ENV:'synthetic',getWXContext:()=>({OPENID:'test-owner'}),database:()=>({})};
  if(name==='./repository')return {createRepository:()=>({get:async()=>null})};
  if(name==='./provider')return {createProvider:()=>({})};
  return require('../cloudfunctions/beautyV3/'+name.slice(2));
 }};
 vm.runInNewContext(fs.readFileSync('cloudfunctions/beautyV3/index.js','utf8'),context);
 const result=await exports.main({action:'settings'});assert.equal(result.ok,true);return result.data;
}
test('released analysis services expose the approved prices when no cloud settings exist',async()=>{
 const data=await settings(undefined);assert.equal(data.pricing.diagnosis,60);assert.equal(data.pricing.problem,20);
});
test('valid environment prices remain configurable and malformed environment does not remove the confirmed release price',async()=>{
 const data=await settings('{"problem":10}');assert.equal(data.pricing.diagnosis,60);assert.equal(data.pricing.problem,10);
 assert.equal((await settings('{broken')).pricing.diagnosis,60);
});
