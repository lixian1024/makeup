'use strict';
function createCloudApp(config){
 const sdk=require('@cloudbase/node-sdk');
 // SDK uses CloudBase/SCF runtime role credentials or its documented server-side environment credentials.
 return sdk.init({env:config.envId});
}
function createCloudRepository({app}){
 const db=app.database();
 const doc=(api,c,id)=>api.collection(c).doc(id);
 const get=async(api,c,id)=>{
  try{const r=await doc(api,c,id).get();return Array.isArray(r.data)?r.data[0]||null:r.data||null;}
  catch(e){if(['DOCUMENT_NOT_FOUND','DATABASE_DOCUMENT_NOT_EXIST'].includes(e.code))return null;throw e;}
 };
 return {
  get:(c,id)=>get(db,c,id),
  async list(c,{offset=0,limit=100}={}){return (await db.collection(c).orderBy('_id','asc').skip(offset).limit(limit).get()).data;},
  async transaction(fn){const r=await db.runTransaction(async tx=>fn({get:(c,id)=>get(tx,c,id),set:async(c,id,data)=>{const {_id,...clean}=data;await doc(tx,c,id).set(clean);},remove:async(c,id)=>{await doc(tx,c,id).remove();}}));return r;},
 };
}
module.exports={createCloudApp,createCloudRepository};
