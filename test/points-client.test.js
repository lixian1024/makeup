const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
function page(beauty,name='center'){let spec;const storage=new Map(),wx={getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),removeStorageSync:k=>storage.delete(k),showToast(){},showShareMenu(){},setNavigationBarTitle(){}};
 const filename=path.resolve('miniprogram/pages',name,name+'.js');vm.runInNewContext(fs.readFileSync(filename,'utf8'),{Page:s=>spec=s,wx,require:key=>key.endsWith('/beauty')?beauty:key.endsWith('/auth')?{currentUser:()=>({openid:'alice'})}:require(path.resolve(path.dirname(filename),key)),setTimeout,clearTimeout});
 return {wx,storage,p:{...spec,data:structuredClone(spec.data),setData(v){Object.assign(this.data,v);}}};}
test('successful native payment still waits for server confirmation and refreshes the wallet',async()=>{
 let calls=[],shown=[];const {p,wx}=page({ensureLogin:()=>true,showError:e=>shown.push(e),call:async(action)=>{
  calls.push(action);if(action==='purchase')return {orderNo:'o1',status:'paying',payment:{paySign:'sig'}};
  if(action==='getOrder')return {orderNo:'o1',status:'paid'};
  if(action==='account')return {wallet:{available:200}};
  if(action==='ledger')return {items:[]};if(action==='pointSettings')return {paymentEnabled:true,packs:[]};
 }});
 p.data.view='points';p.data.settings={paymentEnabled:true,packs:[{id:'p100',points:100,amountFen:600}]};
 wx.requestPayment=o=>{calls.push('native');o.success({});};
 await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});
 assert.deepEqual(calls,['purchase','native','getOrder','account','ledger','pointSettings']);assert.equal(p.data.wallet.available,200);assert.equal(shown.length,0);
});
test('cancelled payment is queried, kept for retry, and never reported as paid',async()=>{
 const sent=[];const {p,wx}=page({ensureLogin:()=>true,showError(){},call:async(action,data)=>{
  if(action==='purchase'){sent.push(data.requestId);return {orderNo:'o1',status:'paying',payment:{paySign:'sig'}};}
  if(action==='getOrder')return {orderNo:'o1',status:'paying'};
 }});
 p.data.settings={paymentEnabled:true,packs:[{id:'p100'}]};wx.requestPayment=o=>o.fail({errMsg:'requestPayment:fail cancel'});
 await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});
 assert.equal(sent.length,2);assert.equal(sent[0],sent[1]);assert.match(p.data.paymentNotice,/取消|未完成/);assert.equal(p.data.paying,false);
});
test('uncertain payment request is not replaced by a new order on retry',async()=>{
 const sent=[];const {p}=page({ensureLogin:()=>true,showError(){},call:async(action,data)=>{if(action==='purchase'){sent.push(data.requestId);throw new Error('network');}}});
 p.data.settings={paymentEnabled:true,packs:[{id:'p100'}]};
 await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});assert.equal(sent[0],sent[1]);
});
test('a lost prepay response can be abandoned locally because native payment was never launched',async()=>{
 const {p,storage}=page({ensureLogin:()=>true,showError(){},call:async()=>{throw new Error('network');}});
 p.data.settings={paymentEnabled:true,packs:[{id:'p100'}]};
 await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});assert.equal(storage.size,1);
 await p.closePayment();assert.equal(storage.size,0);assert.equal(p.data.hasPendingPayment,false);
});

test('buying points on details confirms server settlement and refreshes its visible wallet and ledger',async()=>{
 const calls=[];const {p,wx,storage}=page({loggedIn:()=>true,ensureLogin:()=>true,showError:e=>{throw e;},call:async(action)=>{
  calls.push(action);
  if(action==='purchase')return {orderNo:'mine-order',status:'paying',payment:{paySign:'sig'}};
  if(action==='getOrder')return {orderNo:'mine-order',status:'paid'};
  if(action==='account')return {user:{nickname:'小美'},wallet:{available:200,held:0,spent:20}};
  if(action==='ledger')return {items:[{label:'购买积分',amount:100,createdAt:1000}]};
  if(action==='pointSettings')return {paymentEnabled:true,packs:[{id:'p100',points:100,amountText:'10.00'}]};
 }});
 p.data.view='points';
 p.data.settings={paymentEnabled:true,packs:[{id:'p100'}]};
 wx.requestPayment=o=>{calls.push('native');o.success({});};
 await p.buyPoints({currentTarget:{dataset:{id:'p100'}}});
 assert.deepEqual(calls,['purchase','native','getOrder','account','ledger','pointSettings']);
 assert.equal(p.data.wallet.available,200);assert.equal(p.data.ledger[0].amount,100);assert.equal(p.data.paying,false);assert.equal(storage.size,0);
 assert.equal(p.data.paymentNotice,'积分已到账');
});

test('points details still shows its wallet when the purchase configuration is unavailable',async()=>{
 const {p}=page({loggedIn:()=>true,call:async action=>{
  if(action==='account')return {user:{nickname:'小美'},wallet:{available:150,held:20,spent:30}};
  if(action==='ledger')return {items:[]};
  throw new Error('配置连接失败');
 }});
 p.data.view='points';
 await p.load();
 assert.equal(p.data.wallet.available,150);assert.equal(p.data.wallet.held,20);
 assert.equal(p.data.settings.paymentEnabled,false);assert.equal(p.data.settings.packs.length,0);
});

const rechargePacks=[
 {id:'p100',points:100,amountFen:1000,amountText:'10.00'},
 {id:'p200',points:200,amountFen:2000,amountText:'20.00'},
 {id:'p500',points:500,amountFen:5000,amountText:'50.00'},
 {id:'p1000',points:1000,amountFen:10000,amountText:'100.00'},
];
test('selected recharge submits its server pack ID and retains selection across balance refreshes',async()=>{
 let purchased;const {p,wx}=page({loggedIn:()=>true,ensureLogin:()=>true,showError:e=>{throw e;},call:async(action,data)=>{
  if(action==='pointSettings')return {paymentEnabled:true,packs:rechargePacks};
  if(action==='account')return {user:{nickname:'小美'},wallet:{available:920,held:0,spent:280}};
  if(action==='ledger')return {items:[]};
  if(action==='purchase'){purchased=data;return {orderNo:'selected-order',status:'paying',payment:{paySign:'sig'}};}
  if(action==='getOrder')return {orderNo:'selected-order',status:'paying'};
 }});
 p.data.view='points';
 wx.requestPayment=o=>o.fail({errMsg:'requestPayment:fail cancel'});
 await p.load();assert.equal(p.data.selectedPack.id,'p100');
 p.selectPack({currentTarget:{dataset:{id:'p500'}}});
 await p.load();assert.equal(p.data.selectedPack.id,'p500');
 await p.buySelectedPack();
 assert.equal(purchased.packId,'p500');assert.equal(Object.hasOwn(purchased,'amountFen'),false);
 assert.equal(Object.hasOwn(purchased,'points'),false);
});

test('pending payment restores its original recharge and selection is locked during checkout',async()=>{
 const {p,storage}=page({loggedIn:()=>true,call:async action=>action==='pointSettings'
  ? {paymentEnabled:true,packs:rechargePacks} : action==='ledger' ? {items:[]}
  : {user:{nickname:'小美'},wallet:{available:100,held:0,spent:0}}});
 p.data.view='points';
 storage.set('beautyPointPayment:alice',{requestId:'pending',packId:'p200',orderNo:'old-order'});
 await p.load();assert.equal(p.data.selectedPack.id,'p200');
 p.data.paying=true;p.selectPack({currentTarget:{dataset:{id:'p1000'}}});
 assert.equal(p.data.selectedPack.id,'p200');
});

test('My page only reads the available balance and does not depend on purchase settings',async()=>{
 const calls=[];const {p}=page({loggedIn:()=>true,call:async action=>{
  calls.push(action);if(action!=='account')throw new Error('unexpected request');
  return {user:{nickname:'小美'},wallet:{available:920,held:0,spent:280}};
 }},'mine');
 await p.load();assert.equal(p.data.balance,920);assert.deepEqual(calls,['account']);
});

test('slow ledger and recharge responses do not hide an already loaded wallet',async()=>{
 let finishLedger,finishSettings;
 const {p}=page({loggedIn:()=>true,call:action=>{
  if(action==='account')return Promise.resolve({wallet:{available:920,held:0,spent:280}});
  if(action==='ledger')return new Promise(resolve=>{finishLedger=resolve;});
  return new Promise(resolve=>{finishSettings=resolve;});
 }});
 p.data.view='points';const pending=p.load();await new Promise(setImmediate);
 try {
  assert.equal(p.data.wallet.available,920);
  assert.equal(p.data.loading,false);
  assert.equal(p.data.walletLoading,false);
  assert.equal(p.data.ledgerLoading,true);
  assert.equal(p.data.purchaseLoading,true);
 } finally {
  finishLedger({items:[]});finishSettings({paymentEnabled:true,packs:rechargePacks});await pending;
 }
 assert.equal(p.data.ledgerLoading,false);
});

test('slow ledger cannot block recharge or blank an existing wallet during refresh',async()=>{
 let finishLedger;
 const {p}=page({loggedIn:()=>true,call:action=>{
  if(action==='account')return Promise.resolve({wallet:{available:150,held:0,spent:0}});
  if(action==='ledger')return new Promise(resolve=>{finishLedger=resolve;});
  return Promise.resolve({paymentEnabled:true,packs:rechargePacks});
 }});
 p.data.view='points';p.data.wallet={available:100,held:0,spent:0};p.data.loading=false;
 const pending=p.load();const hidden=p.data.loading;await new Promise(setImmediate);
 try {
  assert.equal(hidden,false);assert.equal(p.data.loading,false);
  assert.equal(p.data.wallet.available,150);assert.equal(p.data.selectedPack.id,'p100');
  assert.equal(p.data.purchaseLoading,false);assert.equal(p.data.ledgerLoading,true);
 } finally {finishLedger({items:[]});await pending;}
});
