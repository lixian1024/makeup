'use strict';
const liveKeys=['name','type','category','description','tags','requirements'];
function present(row,meta={},envId){
 const id=row.id||row._id,asset=(index,role)=>({url:'/api/templates/'+encodeURIComponent(id)+'/assets/'+index,role,note:'云端已登记标准素材',bytes:0});
 const arrays={parameters:[],steps:[],palette:[],tags:[],review:[]};
 const safe={...arrays,id,revision:meta.revision||1,planId:meta.planId||'',name:row.name||id,type:row.type||'portrait',category:'',description:'',notes:meta.notes||'',requirements:'',output:meta.output||'',changeScope:meta.changeScope||'',createdAt:meta.createdAt||'',updatedAt:meta.updatedAt||'',kind:'candidate',original:{},source:{group:'cloud-standard',label:'云端标准模板',path:'v3_templates',originalId:id,note:'后台资料独立保存；标准素材来自已登记云端模板'}};
 for(const k of ['parameters','steps','palette','review'])if(Array.isArray(meta[k]))safe[k]=meta[k];
 for(const k of liveKeys)if(row[k]!==undefined)safe[k]=row[k];
 safe.tags=Array.isArray(safe.tags)?safe.tags:[];
 safe.assets=(row.gallery||[]).map((_,i)=>asset(i,'标准图 '+(i+1)));
 safe.thumbnail=row.cover?asset('cover','模板封面'):safe.assets[0];
 safe.publication={id,status:row.status,cost:row.cost,version:row.version,environment:envId};
 return safe;
}
module.exports={present,liveKeys};
