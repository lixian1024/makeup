const test=require('node:test');
const assert=require('node:assert/strict');
const {presentForClient}=require('../cloudfunctions/beautyV3/client-presentation');
test('older clients can display a ready image without changing its stored settlement stage',()=>{
 const task={id:'t',status:'image_ready',result:{imageFileID:'cloud://test/result.png',steps:[]},tutorial:{status:'queued'}};
 const legacy=presentForClient(task,false);
 assert.equal(legacy.status,'completed');assert.equal(legacy.tutorialPending,true);
 assert.equal(task.status,'image_ready');assert.equal(presentForClient(task,true).status,'image_ready');
 const list=presentForClient({items:[task,{id:'deleted',status:'deleted',result:null}]},false);
 assert.equal(list.items[0].status,'completed');assert.equal(list.items[1].status,'deleted');
 const failed={...task,status:'failed',tutorial:{status:'failed'},error:'教程未完成，积分已返还'};
 const visible=presentForClient(failed,false);
 assert.equal(visible.status,'completed');assert.ok(visible.result.imageFileID);assert.match(visible.result.note,/积分已返还/);
 assert.equal(failed.status,'failed');assert.equal(task.result.note,undefined);
});
