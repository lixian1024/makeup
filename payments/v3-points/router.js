const express=require('express');
const service=require('./index');
const router=express.Router();
for (const action of ['settings','purchase','getOrder','closeOrder']) {
  router.post('/'+action,async(req,res)=>{
    try {res.status(200).json({ok:true,data:await service.handle(action,req)});}
    catch(error) {
      console.error('V3 points request failed',{action,message:error.message});
      res.status(200).json({ok:false,error:error.message || '积分服务暂不可用'});
    }
  });
}
module.exports=router;
