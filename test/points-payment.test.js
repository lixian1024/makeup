const test=require('node:test');
const assert=require('node:assert/strict');
const {createEngine}=require('../cloudfunctions/beautyV3/domain');
function fixture({enabled=true,packs=[{id:'p100',name:'100积分',points:100,amountFen:600}]}={}) {
 const rows=new Map([['users/alice',{status:'active',phoneVerified:true}],['users/bob',{status:'active',phoneVerified:true}]]);let chain=Promise.resolve();
 const repo={get:async(c,id)=>structuredClone(rows.get(c+'/'+id)||null),put:async(c,id,v)=>rows.set(c+'/'+id,structuredClone(v)),
 list:async(c,w)=>[...rows].filter(([k,v])=>k.startsWith(c+'/')&&Object.entries(w).every(([k,x])=>v[k]===x)).map(([,v])=>structuredClone(v)),
 transaction(fn){const next=chain.then(async()=>{const snapshot=structuredClone(rows);try{return await fn(repo);}catch(e){rows.clear();for(const [k,v]of snapshot)rows.set(k,v);throw e;}});chain=next.catch(()=>{});return next;}};
 const result={returnCode:'SUCCESS',resultCode:'SUCCESS',tradeState:'NOTPAY'};
 let created=0, queries=0;
 const payment={ready:()=>enabled,identity:()=>({appid:'wx-app',subMchId:'12345'}),
 create:async order=>{created++;return {timeStamp:'1',nonceStr:'nonce',package:'prepay_id='+order.orderNo,signType:'MD5',paySign:'signed'};},
 query:async()=>{queries++;return {...result};}};
 const engine=createEngine({repo,provider:{},payment,packs,clock:()=>1000,pricing:{diagnosis:60,problem:20}});
 const call=(action,data={},owner='alice')=>engine(owner,{action,...data});
 function paid(order,patch={}) {Object.assign(result,{tradeState:'SUCCESS',outTradeNo:order.orderNo,totalFee:600,feeType:'CNY',subMchId:'12345',subAppid:'wx-app',subOpenid:'alice',transactionId:'wx-transaction-1',...patch});}
 return {rows,repo,engine,call,payment,result,paid,created:()=>created,queries:()=>queries};
}
test('purchase creates an immutable server-priced order, retries reuse it, client amounts are ignored',async()=>{
 const f=fixture();assert.equal((await f.call('settings')).paymentEnabled,true);
 const args={packId:'p100',requestId:'request-1',amountFen:1,points:99999};
 const first=await f.call('purchase',args),second=await f.call('purchase',args);
 assert.equal(first.orderNo,second.orderNo);assert.equal(first.amountFen,600);assert.equal(first.points,100);
 assert.ok(first.payment.paySign);assert.equal((await f.call('orders')).items.length,1);
 assert.equal((await f.call('account')).wallet.available,100);
});
test('missing merchant or pack configuration never creates an order or payment',async()=>{
 for(const options of [{enabled:false},{packs:[]},{packs:[{id:'p100',name:'bad',points:-1,amountFen:600}]}]){
  const f=fixture(options);assert.equal((await f.call('settings')).paymentEnabled,false);
  await assert.rejects(f.call('purchase',{packId:'p100',requestId:'r'}));assert.equal(f.created(),0);assert.equal((await f.call('orders')).items.length,0);
 }
});
test('concurrent paid queries and callback replays credit exactly once with one ledger entry',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});f.paid(o);
 await Promise.all([f.call('getOrder',{orderNo:o.orderNo}),f.engine.reconcilePayment(o.orderNo),f.engine.reconcilePayment(o.orderNo)]);
 assert.equal((await f.call('account')).wallet.available,200);
 assert.equal((await f.call('ledger')).items.filter(x=>x.orderNo===o.orderNo).length,1);
 assert.equal((await f.call('orders')).items[0].status,'paid');
});
test('forged success payload, nonpaid query and cross-user access cannot credit points',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});
 assert.equal((await f.call('getOrder',{orderNo:o.orderNo,status:'paid',transactionId:'forged'})).status,'paying');
 const before=f.queries();await assert.rejects(f.call('getOrder',{orderNo:o.orderNo},'bob'),/无权|不存在/);assert.equal(f.queries(),before);
 assert.equal((await f.call('account')).wallet.available,100);
});
test('paid query must match order, payer, merchant, app, currency and amount',async()=>{
 for(const patch of [{totalFee:1},{subOpenid:'bob'},{subMchId:'999'},{subAppid:'other-app'},{outTradeNo:'other-order'},{feeType:'USD'},{transactionId:''},{returnCode:'FAIL'},{resultCode:'FAIL'}]){
  const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});f.paid(o,patch);
  await assert.rejects(f.call('getOrder',{orderNo:o.orderNo}));assert.equal((await f.call('account')).wallet.available,100);
 }
});
test('a request cannot be reused for another pack, and paid retry returns no new payment',async()=>{
 const f=fixture({packs:[{id:'p100',name:'100积分',points:100,amountFen:600},{id:'p200',name:'200积分',points:200,amountFen:1200}]});
 const o=await f.call('purchase',{packId:'p100',requestId:'r'});
 await assert.rejects(f.call('purchase',{packId:'p200',requestId:'r'}),/请求|订单/);
 f.paid(o);await f.call('getOrder',{orderNo:o.orderNo});const retry=await f.call('purchase',{packId:'p100',requestId:'r'});
 assert.equal(retry.status,'paid');assert.equal(retry.payment,undefined);
});
test('late payment can settle from the stored price even if sales are now disabled',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});f.payment.ready=()=>false;f.paid(o);
 await f.engine.reconcilePayment(o.orderNo);assert.equal((await f.call('account')).wallet.available,200);
});
test('confirmed close allows abandoning an unpaid order without crediting it',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});
 f.payment.close=async()=>{f.result.tradeState='CLOSED';};
 assert.equal((await f.call('closeOrder',{orderNo:o.orderNo})).status,'closed');
 assert.equal((await f.call('account')).wallet.available,100);
});
test('payment racing with close settles rather than marking a paid order closed',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});
 f.payment.close=async()=>{f.paid(o);throw new Error('ORDERPAID');};
 assert.equal((await f.call('closeOrder',{orderNo:o.orderNo})).status,'paid');
 assert.equal((await f.call('account')).wallet.available,200);
});
test('expired prepay parameters are retired by confirmed close rather than reused indefinitely',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});
 const stored=await f.repo.get('v3_orders',o.orderNo);stored.paymentCreatedAt=-3*60*60*1000;await f.repo.put('v3_orders',o.orderNo,stored);
 f.payment.close=async()=>{f.result.tradeState='CLOSED';};
 const retry=await f.call('purchase',{packId:'p100',requestId:'r'});
 assert.equal(retry.status,'closed');assert.equal(retry.payment,undefined);
});
test('removed packs still permit recovery of an existing order snapshot',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'r'});
 await f.repo.put('v3_settings','point-packs',{enabled:true,packs:[{id:'new',name:'new',points:1,amountFen:1}]});
 const retry=await f.call('purchase',{packId:'p100',requestId:'r'});assert.equal(retry.orderNo,o.orderNo);assert.equal(retry.amountFen,600);
});
test('retry after a lost initial response recovers a closed order without requiring pack availability',async()=>{
 const f=fixture(),o=await f.call('purchase',{packId:'p100',requestId:'lost-response'});
 f.payment.close=async()=>{};await f.call('closeOrder',{orderNo:o.orderNo});f.payment.ready=()=>false;
 const recovered=await f.call('purchase',{packId:'p100',requestId:'lost-response'});
 assert.equal(recovered.orderNo,o.orderNo);assert.equal(recovered.status,'closed');assert.equal(recovered.payment,undefined);
});
