const DEFAULT_TEXT_MODEL='qwen3.8-max';
// All production text tasks use the same reviewed model, regardless of stale env overrides.
function textModel(){return DEFAULT_TEXT_MODEL;}
function parseObject(response){
 const value=response?.choices?.[0]?.message?.content;
 try{
  if(typeof value!=='string')throw new Error();
  const parsed=JSON.parse(value.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();
  return parsed;
 }catch(_){throw Object.assign(new Error('分析结果格式异常，请重试'),{code:'INVALID_MODEL_JSON'});}
}
function transient(error){
 const status=error?.statusCode;
 return status===429||[500,502,503,504].includes(status)||['ETIMEDOUT','ECONNRESET','EAI_AGAIN','INVALID_MODEL_JSON'].includes(error?.code);
}
async function requestObject(transport,endpoint,body,key,budget,accept=value=>value){
 for(let attempt=0;attempt<2;attempt++){
  try{
   return accept(parseObject(await budget.run(()=>transport(endpoint,body,key,Math.min(body.max_tokens?27000:12000,budget.remaining())))));
  }catch(error){
   if(attempt||!transient(error)||budget.remaining()<2000)throw error;
   await budget.run(()=>new Promise(resolve=>setTimeout(resolve,100)));
  }
 }
}
module.exports={DEFAULT_TEXT_MODEL,textModel,requestObject};
