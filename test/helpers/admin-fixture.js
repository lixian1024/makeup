const {createMemoryRepository}=require('./admin-memory-repository');
const {readConfig}=require('../../admin/config'),{hashPassword}=require('../../admin/password');
const {createAuthService}=require('../../admin/auth-service'),{createTemplateService}=require('../../admin/template-service'),{createPricingService}=require('../../admin/pricing-service');
const PASSWORD='isolated-browser-test-2026';
async function fixture({origin='http://127.0.0.1:8770',mode='development'}={}){
 const config=readConfig({NODE_ENV:mode,ADMIN_ORIGIN:origin,ADMIN_CLOUDBASE_ENV:'test-env',ADMIN_USERNAME:'test-owner',ADMIN_PASSWORD_HASH:await hashPassword(PASSWORD)}),C=config.collections;
 const repo=createMemoryRepository({[C.templates]:{a:{id:'a',name:'隔离测试模板',type:'hair',category:'短发',description:'仅用于本机验收，不连接生产云端',status:'published',cost:20,version:1,prompt:'generic fixture',cover:'cloud://test-env/cover.png',referenceFileID:'cloud://test-env/main.png',gallery:['cloud://test-env/main.png']}}});
 const app={getTempFileURL:async({fileList})=>({fileList:fileList.map(fileID=>({fileID,tempFileURL:'https://cdn.example.test/fixture.png',code:'SUCCESS'}))})};
 return {config,repo,app,auth:createAuthService({repo,config}),templates:createTemplateService({repo,app,config}),pricing:createPricingService({repo,config}),password:PASSWORD};
}
module.exports={fixture,PASSWORD};
