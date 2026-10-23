// Read settings loaded by Node's --env-file; never print credential values.
const {SEEDREAM_CONFIG}=require('../cloudfunctions/beautyV3/seedream-image');
const {textModel}=require('../cloudfunctions/beautyV3/text-model');
const env=process.env;
const configured=value=>Boolean(value?.trim()&&!/^(your_|replace_|填写|你的)/i.test(value.trim()));
const textReady=configured(env.DASHSCOPE_API_KEY||env.QWEN_API_KEY),imageReady=configured(env.ARK_API_KEY);
console.log('DashScope API Key: '+(textReady?'已配置（不显示内容）':'未配置'));
console.log('Volcengine ARK_API_KEY: '+(imageReady?'已配置（不显示内容）':'未配置'));
try{
 const url=new URL(env.DASHSCOPE_BASE_URL||'https://dashscope.aliyuncs.com/compatible-mode/v1');
 if(url.protocol!=='https:')throw new Error();
 console.log('DASHSCOPE_BASE_URL: '+url.origin+url.pathname);
}catch(_){console.error('DASHSCOPE_BASE_URL: 地址格式无效，须为 HTTPS');process.exitCode=1;}
console.log('文字模型: '+textModel());
console.log('换发型 / 试妆 / 写真: '+SEEDREAM_CONFIG.imageModel+'（火山引擎直连，1K）');
console.log('生图地址: https://ark.cn-beijing.volces.com/api/v3/images/generations');
console.log('旧 OpenRouter Key、生图地址和写真路由开关不再用于 beautyV3。');
console.log('几何检测服务: '+(env.GEOMETRY_SERVICE_URL?'已配置地址':'未配置'));
console.log('本检查未调用模型、未修改云端环境变量。');
if(!textReady||!imageReady)process.exitCode=1;
