'use strict';
const http=require('node:http');
const {readConfig}=require('./config'),{createCloudApp,createCloudRepository}=require('./cloud-repository');
const {createAuthService}=require('./auth-service'),{createTemplateService}=require('./template-service'),{createPricingService}=require('./pricing-service'),{createOnlineHandler}=require('./http-handler');
function start(){const config=readConfig(),app=createCloudApp(config),repo=createCloudRepository({app});const handler=createOnlineHandler({config,auth:createAuthService({repo,config}),templates:createTemplateService({repo,app,config}),pricing:createPricingService({repo,config})});const server=http.createServer(handler);server.requestTimeout=30000;server.headersTimeout=15000;server.on('error',()=>{console.error('线上管理服务启动失败，请检查端口和部署配置');process.exitCode=1;});server.listen(config.port,config.host,()=>console.log('管理员服务已启动：'+config.origin));return server;}
if(require.main===module){try{start();}catch{console.error('管理员服务配置未完成，请查阅 docs/ONLINE_ADMIN.md；未启动免登录模式。');process.exitCode=1;}}
module.exports={start};
