const copy=v=>v===undefined?undefined:structuredClone(v);
function createMemoryRepository(seed={}){
 let state=copy(seed),chain=Promise.resolve();
 return {
  async get(c,id){return copy(state[c]?.[id]||null);},
  async list(c,{offset=0,limit=100}={}){return Object.entries(state[c]||{}).sort(([a],[b])=>a.localeCompare(b)).slice(offset,offset+limit).map(([id,v])=>({_id:id,...copy(v)}));},
  transaction(fn){const next=chain.catch(()=>{}).then(async()=>{const staged=copy(state);const result=await fn({get:async(c,id)=>copy(staged[c]?.[id]||null),set:async(c,id,v)=>{(staged[c]??={})[id]=copy(v);},remove:async(c,id)=>{if(staged[c])delete staged[c][id];}});state=staged;return result;});chain=next;return next;},
  dump:()=>copy(state),
 };
}
module.exports={createMemoryRepository};
