const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
function page(name, beauty, timers = {}) {
  let spec;
  const native = {
    getStorageSync: () => "",
    setStorageSync() {},
    removeStorageSync() {},
    setNavigationBarTitle() {},
    navigateTo() {},
    redirectTo() {},
    showToast() {},
    getImageInfo() {},
  };
  const fn = path.join(__dirname, "../miniprogram/pages", name, name + ".js");
  vm.runInNewContext(
    fs.readFileSync(fn, "utf8"),
    {
      Page: (s) => (spec = s),
      require: (key) =>
        key.endsWith("/beauty")
          ? beauty
          : key.endsWith("/auth")
            ? { currentUser: () => ({ _id: "alice" }), ...timers.auth }
            : require(path.resolve(path.dirname(fn), key)),
      wx: native,
      getApp: () => ({ globalData: {} }),
      setTimeout,
      clearTimeout,
      ...timers,
      console,
    },
    { filename: fn },
  );
  const instance = {
    ...spec,
    data: structuredClone(spec.data),
    setData(p) {
      for (const [k, v] of Object.entries(p)) {
        const bits = k.split(".");
        let target = this.data;
        bits.slice(0, -1).forEach((b) => (target = target[b]));
        target[bits.at(-1)] = v;
      }
    },
  };
  return { instance, native };
}

test("protected personal page loads when returning from login", async () => {
  let logged = false;
  const b = {
    ensureLogin: () => logged,
    loggedIn: () => logged,
    call: async (action) =>
      action === "account"
        ? { profile: { gender: "女", preferences: [] } }
        : {},
  };
  const { instance: p } = page("center", b);
  p.onLoad({ view: "profile" });
  logged = true;
  await p.onShow();
  await new Promise((r) => setImmediate(r));
  assert.equal(p.data.loading, false);
});

test("task detail retries network failures and shows completion without resubmitting", async () => {
  const timers = new Map(); let serial = 0, calls = 0;
  const { instance: p } = page("task", {
    call: async (action) => {
      assert.equal(action, "getTask");
      if (++calls < 3) throw new Error("临时网络错误");
      return { id: "t", type: "portrait", status: "completed", cost: 20, result: {imageUrl: "https://example.test/result.png"} };
    },
  }, {setTimeout: (fn, ms) => { timers.set(++serial, {fn, ms}); return serial; }, clearTimeout: id => timers.delete(id)});
  p.id = "t"; p.visible = true;
  await p.load();
  assert.equal(timers.size, 1);
  const first = [...timers.values()][0]; timers.clear();
  assert.ok(first.ms >= 2000 && first.ms <= 30000);
  await first.fn();
  const second = [...timers.values()][0]; timers.clear();
  assert.ok(second.ms > first.ms && second.ms <= 30000);
  await second.fn();
  assert.equal(p.data.task.status, "completed");
  assert.equal(p.data.error, "");
  assert.equal(timers.size, 0);
});

test("task detail never overlaps status requests and stops retries when hidden", async () => {
  const timers = new Map(); let serial = 0, calls = 0; const rejects = [];
  const { instance: p } = page("task", {call: () => { calls++; return new Promise((_, r) => rejects.push(r)); }},
    {setTimeout: (fn, ms) => {timers.set(++serial, {fn, ms}); return serial;}, clearTimeout: id => timers.delete(id)});
  p.id = "t"; p.visible = true;
  const pending = p.load();
  const duplicate = p.load();
  const observed = calls;
  p.onHide(); rejects.forEach(reject => reject(new Error("网络错误")));
  await Promise.all([pending, duplicate]);
  assert.equal(observed, 1);
  assert.equal(timers.size, 0);
});

test("task center recovers from a transient query failure without a page revisit", async () => {
  const timers = new Map(); let serial = 0, calls = 0;
  const {instance:p} = page("tasks", {loggedIn:()=>true,call:async()=>{
    if (++calls === 1) throw new Error("临时网络错误");
    return {items:[{id:"t",type:"portrait",status:"completed",cost:20}]};
  }}, {setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial;},clearTimeout:id=>timers.delete(id)});
  p.visible = true; await p.load();
  assert.equal(timers.size,1);
  const retry=[...timers.values()][0]; timers.clear(); await retry.fn();
  assert.equal(p.data.items[0].status,"completed");
  assert.equal(p.data.error,""); assert.equal(timers.size,0);
});

test("completed generation is rendered immediately and a stale processing poll cannot replace it", async()=>{
 const timers=new Map();let serial=0,complete,poll,reads=0;
 const {instance:p}=page('task',{call:action=>{
   if(action==='runTask')return new Promise(resolve=>complete=resolve);
   if(++reads===1)return Promise.resolve({id:'t',type:'portrait',status:'queued',cost:20});
   return new Promise(resolve=>poll=resolve);
 }},{setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial;},clearTimeout:id=>timers.delete(id)});
 p.id='t';p.visible=true;await p.load();const pending=p.load();
 complete({id:'t',type:'portrait',status:'completed',cost:20,result:{imageUrl:'https://example.test/result.png'}});
 await new Promise(setImmediate);
 assert.equal(p.data.task.status,'completed');assert.equal(timers.size,0);
 poll({id:'t',type:'portrait',status:'processing',cost:20});await pending;
 assert.equal(p.data.task.status,'completed');assert.equal(timers.size,0);
});
test('image_ready response displays image immediately and starts one independent tutorial request',async()=>{
 const timers=new Map();let serial=0,image,finishTutorial,tutorialCalls=0;
 const {instance:p}=page('task',{call:action=>{
  if(action==='getTask')return Promise.resolve({id:'t',type:'makeup',status:'queued',cost:20,revision:0});
  if(action==='runTask')return new Promise(resolve=>image=resolve);
  if(action==='runTutorial'){tutorialCalls++;return new Promise(resolve=>finishTutorial=resolve);}
 }},{setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial;},clearTimeout:id=>timers.delete(id)});
 p.id='t';p.visible=true;await p.load();
 const ready={id:'t',type:'makeup',status:'image_ready',cost:20,revision:2,tutorial:{status:'queued'},result:{imageUrl:'https://example.test/result.png',steps:[]}};
 image(ready);await new Promise(setImmediate);
 assert.equal(p.data.task.hasImage,true);assert.equal(p.data.task.status,'image_ready');assert.equal(tutorialCalls,1);
 p.renderTask({...ready,revision:1,status:'processing',result:null});
 assert.equal(p.data.task.hasImage,true);
 finishTutorial({...ready,status:'completed',revision:4,tutorial:{status:'completed'},result:{...ready.result,steps:[{title:'眼影',action:'晕染'}]}});
 await new Promise(setImmediate);assert.equal(p.data.task.result.steps.length,1);assert.equal(timers.size,0);
 p.renderTask(ready);assert.equal(p.data.task.status,'completed');
 p.renderTask({...ready,revision:5,status:'deleted',result:null});p.renderTask({...ready,revision:4,status:'completed'});
 assert.equal(p.data.task.status,'deleted');
});
test('tutorial failure retains image availability and completed-image controls',()=>{
 const {instance:p}=page('task',{});
 p.renderTask({id:'t',type:'hair',status:'failed',cost:20,revision:4,tutorial:{status:'failed'},result:{imageUrl:'https://example.test/result.png',steps:[]}});
 assert.equal(p.data.task.hasImage,true);assert.equal(p.data.task.active,false);assert.equal(p.data.task.pointsText,'已返还 20 积分');
});
test('image visibility timing is recorded on the first result load, never on an original-photo load',()=>{
 const {instance:p,native}=page('task',{});const storage=new Map();
 native.getStorageSync=key=>storage.get(key);native.setStorageSync=(key,value)=>storage.set(key,value);
 p.id='t';storage.set('beautyStarted:t',Date.now()-1000);
 p.renderTask({id:'t',type:'makeup',status:'image_ready',result:{imageUrl:'https://example.test/result.png'}});
 p.data.showBefore=true;p.imageLoaded();assert.equal(storage.has('beautyTiming:t'),false);
 p.data.showBefore=false;p.imageLoaded();const timing=storage.get('beautyTiming:t');
 assert.ok(timing.imageVisibleMs>=1000);assert.ok(timing.imageVisibleMs<1200);
 p.imageLoaded();assert.equal(storage.get('beautyTiming:t').imageLoadedAt,timing.imageLoadedAt);
});
test("task polling does not restart after page is hidden during a request", async () => {
  let resolve;
  const b = {
    loggedIn: () => true,
    call: () => new Promise((r) => (resolve = r)),
  };
  const { instance: p } = page("tasks", b);
  p.onShow();
  p.onHide();
  resolve({
    items: [{ id: "1", type: "hair", status: "processing", cost: 20 }],
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(Boolean(p.timer), false);
  clearTimeout(p.timer);
});
test("makeup review uploads only the after mode without a bare issue", async () => {
  let request;
  const b = { ensureLogin: () => true, cloudEnvId: 'test',
    call: async (action, data) => {
      if (action === 'checkPhoto') { request = data; return { passed: true, id: 'c1', cost: 10 }; }
      return { wallet: { available: 100 } };
    },
  };
  const { instance: p, native } = page('flow', b);
  native.getImageInfo = async () => ({ type: 'jpg' });
  native.cloud = { uploadFile: async () => ({ fileID: 'cloud://test/input' }) };
  p.setType('problem');
  p.data.photo = '/photo.jpg'; p.data.consented = true;
  p.data.mode = 'bare'; p.data.issue = '底妆';
  await p.checkPhoto();
  assert.equal(request.mode, 'after');
  assert.equal(Object.hasOwn(request, 'issue'), false);
  assert.equal(p.data.stage, 'confirm');
});

test("guest task tab clears private tasks from the previous session", async () => {
  const { instance: p } = page("tasks", { loggedIn: () => false });
  p.data.items = [{ id: "private" }];
  p.data.all = [{ id: "private" }];
  p.onShow();
  assert.equal(p.data.items.length, 0);
  assert.equal(p.data.all.length, 0);
});

test("balance refresh failure after successful check keeps the checked input file", async () => {
  const b = {
    ensureLogin: () => true,
    cloudEnvId: "test",
    call: async (action) => {
      if (action === "checkPhoto")
        return { passed: true, id: "check1", cost: 20 };
      throw new Error("余额暂时不可用");
    },
  };
  const { instance: p, native } = page("flow", b);
  let removed = false;
  native.getImageInfo = async () => ({ type: "jpg" });
  native.cloud = {
    uploadFile: async () => ({ fileID: "cloud://test/input" }),
    deleteFile: async () => {
      removed = true;
    },
  };
  p.data.photo = "/photo.jpg";
  p.data.consented = true;
  p.data.type = "diagnosis";
  p.data.balance = 100;
  await p.checkPhoto();
  assert.equal(removed, false);
  assert.equal(p.data.check.id, "check1");
});

test("authenticated account is not presented as a guest while account service is unavailable", async () => {
  const { instance: p } = page("mine", {
    loggedIn: () => true,
    call: async () => {
      throw new Error("服务暂不可用");
    },
  });
  p.onShow();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(p.data.loggedIn, true);
  assert.equal(p.data.nickname, "小美");
  assert.equal(p.data.balance, null);
});


test("inspiration renders templates before a slow favorites response", async () => {
  let finishFavorites;
  const {instance:p} = page("templates", {
    catalog: async () => ({items:[{id:"m1",type:"makeup",category:"日常"}],error:""}),
    loggedIn: () => true,
    call: () => new Promise(resolve => { finishFavorites = resolve; }),
  });
  const pending = p.load();
  await new Promise(setImmediate);
  assert.equal(p.data.items[0]?.id, "m1");
  assert.equal(p.data.loading, false);
  finishFavorites({ids:["m1"]});
  await pending;
  await new Promise(setImmediate);
  assert.equal(p.data.items[0].favorited, true);
});

test("inspiration applies a home category immediately while refreshing", async () => {
  let finishCatalog;
  const {instance:p,native} = page("templates", {
    catalog: () => new Promise(resolve => { finishCatalog = resolve; }),
    loggedIn: () => false,
  });
  p.data.all = [{id:"m1",type:"makeup"},{id:"h1",type:"hair"}];
  p.filter();
  native.getStorageSync = () => "hair";
  p.onShow();
  assert.equal(p.data.type,"hair");
  assert.equal(p.data.items[0]?.id,"h1");
  finishCatalog({items:p.data.all,error:""});
  await new Promise(setImmediate);
});

test("an old favorites response cannot restore a logged out user's favorites", async () => {
  let logged = true, finishFavorites;
  const {instance:p} = page("templates", {
    catalog: async () => ({items:[{id:"m1",type:"makeup"}],error:""}),
    loggedIn: () => logged,
    call: () => new Promise(resolve => { finishFavorites = resolve; }),
  });
  const pending = p.load();
  await new Promise(setImmediate);
  logged = false;
  p.onShow();
  finishFavorites({ids:["m1"]});
  await pending;
  await new Promise(setImmediate);
  assert.equal(p.data.items[0]?.favorited,false);
});

test("a slow favorites read cannot undo a completed heart click", async () => {
  let finishRead;
  const {instance:p} = page("templates", {
    catalog: async () => ({items:[{id:"m1",type:"makeup"}],error:""}),
    loggedIn: () => true, ensureLogin: () => true,
    call: (action, data) => data?.id ? Promise.resolve({ids:["m1"]}) :
      new Promise(resolve => { finishRead = resolve; }),
  });
  const pending = p.load(); await new Promise(setImmediate);
  await p.favorite({detail:{id:"m1"}});
  assert.equal(p.data.items[0].favorited,true);
  finishRead({ids:[]}); await pending;
  assert.equal(p.data.items[0].favorited,true);
});

test("a pending heart response cannot restore favorites after logout", async () => {
  let logged=true, finishWrite;
  const {instance:p} = page("templates", {
    catalog: async () => ({items:[{id:"m1",type:"makeup"}],error:""}),
    loggedIn: () => logged, ensureLogin: () => true,
    call: () => new Promise(resolve => { finishWrite=resolve; }),
  });
  p.data.all=[{id:"m1",type:"makeup"}];p.filter();
  const pending=p.favorite({detail:{id:"m1"}});
  logged=false;p.onShow();await new Promise(setImmediate);
  finishWrite({ids:["m1"]});await pending;
  assert.equal(p.data.items[0].favorited,false);
});

test('home renders balance before slow tasks and coalesces overlapping refreshes', async()=>{
 let finishTasks;const calls=[];
 const {instance:p}=page('index',{loggedIn:()=>true,call:action=>{
  calls.push(action);return action==='account'?Promise.resolve({user:{nickname:'小美'},wallet:{available:123}}):new Promise(r=>finishTasks=r);
 }});
 const first=p.onShow(),second=p.onShow();await new Promise(setImmediate);
 const balance=p.data.balance;
 finishTasks({items:[]});await Promise.all([first,second]);
 assert.equal(balance,123);assert.equal(calls.length,2);
});
test('home task query failure does not discard a successful balance',async()=>{
 const {instance:p}=page('index',{loggedIn:()=>true,call:async action=>{
  if(action==='listTasks')throw new Error('任务查询失败');
  return {user:{nickname:'小美'},wallet:{available:123}};
 }});
 await p.onShow();await new Promise(setImmediate);assert.equal(p.data.balance,123);
});
test('home ignores pending private data after logout',async()=>{
 let logged=true;const pending=[];
 const {instance:p}=page('index',{loggedIn:()=>logged,call:()=>new Promise(r=>pending.push(r))});
 const first=p.onShow();logged=false;p.onShow();
 pending[0]({user:{nickname:'旧用户'},wallet:{available:999}});pending[1]({items:[]});
 await first;await new Promise(setImmediate);assert.equal(p.data.balance,null);assert.equal(p.data.nickname,'游客');
});
for(const view of ['orders','favorites','invite','profile'])test(`${view} keeps current content visible during refresh`,async()=>{
 let finish;let reads=0;
 const result={items:[],user:{nickname:'小美'},profile:{preferences:[]},enabled:true,reward:50};
 const {instance:p}=page('center',{loggedIn:()=>true,ensureLogin:()=>true,call:()=>++reads===1?Promise.resolve(result):new Promise(r=>finish=r)});
 p.onLoad({view});await p.onShow();const pending=p.onShow();
 const loading=p.data.loading,refreshing=p.data.refreshing;finish(result);await pending;
 assert.equal(loading,false);assert.equal(refreshing,true);assert.equal(p.data.refreshing,false);
});
for(const view of ['privacy','feedback'])test(`${view} local content is ready without network`,()=>{
 const {instance:p}=page('center',{call:()=>assert.fail('unexpected network')});
 p.onLoad({view});assert.equal(p.data.loading,false);
});
test('center discards a previous account refresh after logout',async()=>{
 let finish,logged=true;
 const {instance:p}=page('center',{loggedIn:()=>logged,ensureLogin:()=>logged,call:()=>new Promise(r=>finish=r)});
 p.onLoad({view:'orders'});const pending=p.onShow();logged=false;p.onShow();
 finish({items:[{orderNo:'private'}]});await pending;assert.equal(p.data.orders.length,0);
});
test('template remains visible when secondary favorite lookup fails',async()=>{
 const {instance:p}=page('template',{getTemplate:async()=>({id:'m',type:'makeup'}),loggedIn:()=>true,call:async()=>{throw new Error('收藏读取失败');}});
 await p.onLoad({id:'m'});assert.equal(p.data.item.id,'m');assert.equal(p.data.error,'');assert.equal(p.data.loading,false);
});
test('photo checking overlaps independent balance lookup with image validation',async()=>{
 let finishCheck;const calls=[];
 const {instance:p,native}=page('flow',{ensureLogin:()=>true,call:action=>{
  calls.push(action);if(action==='checkPhoto')return new Promise(r=>finishCheck=r);
  return Promise.resolve({wallet:{available:100}});
 }});
 native.getImageInfo=async()=>({type:'jpg'});native.cloud={uploadFile:async()=>({fileID:'cloud://input'})};
 p.data.photo='/photo.jpg';p.data.consented=true;p.data.type='diagnosis';
 const pending=p.checkPhoto();await new Promise(setImmediate);const balanceStarted=calls.includes('account');
 finishCheck({passed:true,id:'c',cost:20});await pending;
 assert.equal(balanceStarted,true);assert.equal(p.data.balance,100);assert.equal(p.data.stage,'confirm');
});
test('home refreshes balance on return even while the previous task query is pending',async()=>{
 let finishTasks,reads=0;
 const {instance:p}=page('index',{loggedIn:()=>true,call:action=>action==='account'
  ?Promise.resolve({user:{nickname:'小美'},wallet:{available:++reads===1?100:80}})
  :new Promise(r=>finishTasks=r)});
 const first=p.onShow();await new Promise(setImmediate);const oldTasks=finishTasks;
 p.onHide();const second=p.onShow();await new Promise(setImmediate);const balance=p.data.balance;
 oldTasks({items:[]});finishTasks({items:[]});await Promise.all([first,second]);assert.equal(balance,80);
});
test('a profile background refresh cannot overwrite current edits',async()=>{
 let finish,reads=0;
 const result={user:{nickname:'小美'},profile:{preferences:[]}};
 const {instance:p}=page('center',{loggedIn:()=>true,ensureLogin:()=>true,call:()=>++reads===1?Promise.resolve(result):new Promise(r=>finish=r)});
 p.onLoad({view:'profile'});await p.onShow();const pending=p.onShow();
 p.input({currentTarget:{dataset:{key:'nickname'}},detail:{value:'新昵称'}});
 finish(result);await pending;assert.equal(p.data.profile.nickname,'新昵称');
});
test('a changed account cannot see old orders during refresh or receive its late response',async()=>{
 let user={_id:'alice'},finish;const result={items:[{orderNo:'alice-private'}]};let reads=0;
 const {instance:p}=page('center',{loggedIn:()=>true,ensureLogin:()=>true,call:()=>++reads===1?Promise.resolve(result):new Promise(r=>finish=r)}, {auth:{currentUser:()=>user}});
 p.onLoad({view:'orders'});await p.onShow();const old=p.onShow(),oldFinish=finish;
 user={_id:'bob'};const next=p.onShow(),newFinish=finish;
 assert.equal(p.data.orders.length,0);assert.equal(p.data.loading,true);
 newFinish({items:[]});await next;oldFinish(result);await old;assert.equal(p.data.orders.length,0);
});
test('points clears the previous wallet and ledger when account changes',async()=>{
 let user={_id:'alice'},hold=false;const pending=[];
 const {instance:p}=page('center',{loggedIn:()=>true,ensureLogin:()=>true,call:action=>hold?new Promise(r=>pending.push({action,finish:r})):
 Promise.resolve(action==='account'?{wallet:{available:100}}:action==='ledger'?{items:[{label:'private',amount:100}]}:{packs:[]})}, {auth:{currentUser:()=>user}});
 p.onLoad({view:'points'});await p.onShow();user={_id:'bob'};hold=true;const next=p.onShow();
 const wallet=p.data.wallet,count=p.data.ledger.length;
 for(const item of pending)item.finish(item.action==='account'?{wallet:{available:50}}:item.action==='ledger'?{items:[]}:{packs:[]});
 await next;assert.equal(wallet,null);assert.equal(count,0);assert.equal(p.data.wallet.available,50);
});
