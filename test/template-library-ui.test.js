const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const catalog={schemaVersion:1,revision:1,storage:{catalog:'catalog.json'},materials:[],records:['a','b'].map(id=>({id,revision:1,type:'hair',kind:'reference',name:id,category:'',tags:[],description:'',notes:'',source:{label:'design'},assets:[],parameters:[],steps:[],palette:[],review:[]}))};
const reply=data=>({ok:true,json:async()=>data});

function harness(fetch,protocol='http:') {
  const elements=new Map();
  const element=key=>{
    if(!elements.has(key))elements.set(key,{innerHTML:'',textContent:'',hidden:false,disabled:false,open:false,listeners:{},callbacks:{},classList:{toggle(){}},addEventListener(type,fn){(this.callbacks[type]||=[]).push(fn);this.listeners[type]=(...args)=>this.callbacks[type].forEach(f=>f(...args));},showModal(){this.open=true;},close(){this.open=false;},focus(){}});
    return elements.get(key);
  };
  const form=element('#edit-form');
  form.elements=Object.fromEntries(['name','type','category','description','notes','tags','cost','status'].map(key=>[key,{value:'',disabled:false,focus(){}}]));
  form.querySelectorAll=()=>[...Object.values(form.elements),element('#cancel-edit'),element('#save-edit')];
  const context={window:{TemplateLibraryModel:require('../prototype_v4/template-library-model'),TEMPLATE_LIBRARY_SNAPSHOT:structuredClone(catalog),addEventListener(){}},document:{querySelector:element,querySelectorAll:()=>[]},location:{protocol,hash:'#template/a'},fetch,Intl,crypto:require('node:crypto'),setTimeout:()=>0,clearTimeout(){}};
  const source=fs.readFileSync(path.join(__dirname,'../prototype_v4/template-library.js'),'utf8').replace('  load();\n})();','  window.testUI={state,openEdit,saveEdit,load,renderLibrary,selectVisible,setSelection,changeFilters,runListAction,checkAllSync,renderPricing,loadPricing,savePricing,checkPricing};\n})();');
  vm.runInNewContext(source,context);
  const ui=context.window.testUI;
  ui.state.data=structuredClone(catalog);
  ui.state.detail=ui.state.data.records[0];ui.openEdit();
  return {ui,context,form,element,submit:()=>ui.saveEdit({preventDefault(){},currentTarget:form})};
}

test('an in-flight save prevents cancelling or opening another edit session',async()=>{
  let finish;
  const patch=new Promise(resolve=>finish=resolve);
  const h=harness(async(url,options={})=>options.method==='PATCH'?patch:reply(catalog));
  const pending=h.submit();
  h.element('#cancel-edit').listeners.click();
  assert.equal(h.element('#edit-dialog').open,true);
  assert.equal(h.element('#cancel-edit').disabled,true);
  h.ui.state.detail=catalog.records[1];h.ui.openEdit();
  assert.equal(h.ui.state.editing.id,'a');
  h.context.location.hash='#template/b';
  finish(reply({...catalog.records[0],revision:2}));await pending;
  assert.equal(h.ui.state.detail.id,'b');
});

test('a committed PATCH closes the old edit revision even when refreshing the list fails',async()=>{
  let writes=0;
  const h=harness(async(url,options={})=>{
    if(options.method==='PATCH'){writes++;return reply({...catalog.records[0],name:'saved',revision:2});}
    throw new Error('network down');
  });
  await h.submit();
  assert.equal(writes,1);
  assert.equal(h.element('#edit-dialog').open,false);
  assert.equal(h.ui.state.editing,null);
  assert.equal(h.ui.state.detail.revision,2);
  assert.equal(h.ui.state.data.records[0].name,'saved');
  assert.match(h.element('#global-error').textContent,/已保存/);
});

test('file mode reads the persisted snapshot without API calls and cannot open an edit session',async()=>{
  let requests=0;
  const h=harness(async()=>{requests++;throw new Error('file mode must not fetch');},'file:');
  await h.ui.load();
  assert.equal(requests,0);
  assert.match(h.element('#connection-banner').textContent,/只读快照/);
  assert.match(h.element('#content').innerHTML,/只读快照/);
  assert.equal(h.element('#edit-dialog').open,false);
  assert.equal(h.ui.state.data.records.length,2);
});


test('cloud editor submits numeric price, shelf state and current cloud version before showing synced result',async()=>{
 let request;
 const h=harness(async(url,options={})=>{if(options.method==='PATCH'){request=JSON.parse(options.body);return reply({...catalog.records[0],publication:{status:'draft',cost:35,version:7},revision:2});}return reply(catalog);});
 h.ui.state.data.cloud={connected:true};h.ui.state.editing.publication={status:'published',cost:20,version:6};
 h.form.elements.cost.value='35';h.form.elements.status.value='draft';await h.submit();
 assert.equal(request.changes.cost,35);assert.equal(request.changes.status,'draft');assert.equal(request.expectedCloudVersion,6);assert.ok(request.requestId);
 assert.match(h.element('#toast').textContent,/已同步/);
});
test('pending cloud confirmation keeps old price and presents an explicit result check',async()=>{
 const h=harness(async()=>reply({pending:true,operationId:'11111111-1111-4111-8111-111111111111',message:'请确认'}));
 h.ui.state.data.cloud={connected:true};h.ui.state.editing.publication={status:'published',cost:20,version:6};
 h.form.elements.cost.value='35';h.form.elements.status.value='draft';await h.submit();
 assert.equal(h.ui.state.data.records[0].publication,undefined);
 assert.equal(h.ui.state.data.syncOperations.length,1);assert.match(h.element('#sync-operations').innerHTML,/检查同步结果/);
 assert.doesNotMatch(h.element('#toast').textContent,/已同步/);
});


test('repeated navigation registers one confirmation listener and performs one result check',async()=>{
 let checks=0;const data=structuredClone(catalog);data.cloud={connected:true};data.syncOperations=[{operationId:'11111111-1111-4111-8111-111111111111',message:'确认'}];
 const h=harness(async(url,options={})=>{if(options.method==='POST'){checks++;return reply({pending:true,message:'等待确认'});}return reply(url==='/api/catalog'?data:data.records[0]);});
 h.element('#edit-dialog').close();h.ui.state.editing=null;
 await h.ui.load();await h.ui.load();
 const button={dataset:{checkOperation:data.syncOperations[0].operationId},disabled:false};
 h.element('#sync-operations').listeners.click({target:{closest:()=>button}});
 await new Promise(setImmediate);assert.equal(checks,1);
});

function listHarness(fetch,protocol='http:'){
 const h=harness(fetch,protocol);h.element('#edit-dialog').close();h.ui.state.editing=null;h.context.location.hash='#library';
 h.ui.state.data.cloud={connected:true};
 h.ui.state.data.records.forEach(r=>{r.publication={status:'published',cost:20,version:6};});
 h.ui.renderLibrary();
 return h;
}
test('select all is limited to visible editable rows and changing filters clears the selection',()=>{
 const h=listHarness(async()=>reply({}));
 h.ui.changeFilters({q:'a'});h.ui.selectVisible(true);
 assert.deepEqual([...h.ui.state.selected],['a']);
 h.ui.changeFilters({q:''});assert.equal(h.ui.state.selected.size,0);
 h.ui.state.data.syncOperations=[{templateId:'b',operationId:'pending'}];h.ui.selectVisible(true);
 assert.deepEqual([...h.ui.state.selected],['a']);
 h.ui.renderLibrary();
 const html=h.element('#catalog-results').innerHTML;
 assert.match(html,/全选当前筛选结果/);assert.match(html,/data-list-price="a"/);assert.match(html,/data-list-status="a"/);
 assert.doesNotMatch(html,/<a class="template-card"/);
});
test('batch actions reuse per-template versions, report partial failures and never mark pending rows synced',async()=>{
 const requests=[];
 const h=listHarness(async(url,options={})=>{
  requests.push({url,body:JSON.parse(options.body)});
  if(url.endsWith('/a'))return reply({pending:true,templateId:'a',operationId:'11111111-1111-4111-8111-111111111111',message:'等待确认'});
  return {ok:false,status:409,json:async()=>({error:'云端版本已变化'})};
 });
 await h.ui.runListAction(['a','b'],{cost:35});
 assert.equal(requests.length,2);assert.equal(requests[0].body.expectedCloudVersion,6);assert.equal(requests[0].body.revision,1);
 assert.deepEqual(requests.map(r=>r.body.changes.cost),[35,35]);assert.notEqual(requests[0].body.requestId,requests[1].body.requestId);
 assert.equal(h.ui.state.data.records[0].publication.cost,20);
 assert.equal(h.ui.state.listResults.a.status,'pending');assert.equal(h.ui.state.listResults.b.status,'failed');
 assert.equal(h.ui.state.data.syncOperations.length,1);assert.match(h.element('#catalog-results').innerHTML,/云端版本已变化/);
});
test('inline status waits for a confirmed result and duplicate clicks cannot resubmit',async()=>{
 let finish,writes=0;
 const h=listHarness(async()=>{writes++;return new Promise(resolve=>finish=resolve);});
 const pending=h.ui.runListAction(['a'],{status:'draft'});
 await h.ui.runListAction(['a'],{status:'draft'});assert.equal(writes,1);
 assert.equal(h.ui.state.data.records[0].publication.status,'published');
 finish(reply({...h.ui.state.data.records[0],revision:2,publication:{status:'draft',cost:20,version:7}}));await pending;
 assert.equal(h.ui.state.data.records[0].publication.status,'draft');assert.equal(h.ui.state.listResults.a.status,'completed');
 assert.equal(h.ui.state.listBusy,false);
});
test('invalid bulk prices and disconnected or file snapshots never issue writes',async()=>{
 let writes=0;const h=listHarness(async()=>{writes++;return reply({});});
 for(const cost of [0,1.5,100001,NaN])await h.ui.runListAction(['a'],{cost});
 h.ui.state.data.cloud.connected=false;await h.ui.runListAction(['a'],{cost:30});
 const offline=listHarness(async()=>{writes++;return reply({});},'file:');await offline.ui.runListAction(['a'],{status:'draft'});
 assert.equal(writes,0);
});
test('check all resolves confirmed rows without resubmitting writes and retains unconfirmed rows',async()=>{
 const requests=[];
 const h=listHarness(async(url,options={})=>{
  requests.push({url,method:options.method});
  if(url.includes('/one/'))return reply({record:{...h.ui.state.data.records[0],revision:2,publication:{status:'draft',cost:35,version:7}}});
  return reply({pending:true,message:'仍待确认'});
 });
 h.ui.state.data.syncOperations=[{operationId:'one',templateId:'a'},{operationId:'two',templateId:'b'}];
 await h.ui.checkAllSync();
 assert.equal(requests.length,2);assert.ok(requests.every(r=>r.method==='POST'&&r.url.endsWith('/check')));
 assert.equal(h.ui.state.data.records[0].publication.cost,35);
 assert.deepEqual(h.ui.state.data.syncOperations.map(o=>o.templateId),['b']);
 assert.equal(h.ui.state.listResults.a.status,'completed');assert.equal(h.ui.state.listResults.b.status,'pending');
});

test('a catalog refresh in flight prevents list writes using the previous version',async()=>{
 let finish,writes=0;const h=listHarness(async(url,options={})=>{
  if(options.method==='PATCH'){writes++;return reply({});}
  return new Promise(resolve=>finish=resolve);
 });
 const reading=h.ui.load();await h.ui.runListAction(['a'],{cost:35});
 assert.equal(writes,0);finish(reply({...h.ui.state.data,revision:2}));await reading;
 assert.equal(h.ui.state.loading,false);
});
test('an ambiguous check conflict retains the pending operation until an authoritative refresh',async()=>{
 const h=listHarness(async()=>({ok:false,status:409,json:async()=>({error:'云端模板已变化，请刷新后核对'})}));
 h.ui.state.data.syncOperations=[{operationId:'one',templateId:'a'}];
 await h.ui.checkAllSync();
 assert.equal(h.ui.state.data.syncOperations.length,1);assert.equal(h.ui.state.listResults.a.status,'pending');
});
test('confirming a template after leaving its detail does not replace the current materials page',async()=>{
 const h=listHarness(async()=>reply({record:{...catalog.records[0],publication:{status:'draft',cost:20,version:7}}}));
 h.context.location.hash='#materials';h.ui.state.detail=h.ui.state.data.records[0];h.element('#content').innerHTML='Materials page';
 h.ui.state.data.syncOperations=[{operationId:'one',templateId:'a'}];await h.ui.checkAllSync();
 assert.equal(h.element('#content').innerHTML,'Materials page');
});
test('status-only list saves preserve an unsaved inline price draft',async()=>{
 const h=listHarness(async()=>reply({...catalog.records[0],publication:{status:'draft',cost:20,version:7}}));
 h.ui.state.priceDrafts.a='35';await h.ui.runListAction(['a'],{status:'draft'});
 assert.equal(h.ui.state.priceDrafts.a,'35');assert.equal(h.ui.state.data.records[0].publication.cost,20);
});
test('service pricing keeps confirmed prices while a save is pending and checks without repeating the write',async()=>{
 let writes=0,checks=0;
 const h=harness(async(url,options={})=>{
  if(options.method==='PATCH'){writes++;assert.deepEqual(JSON.parse(options.body).pricing,{diagnosis:60,problem:20});return reply({pending:true,operationId:'pending-pricing',message:'待确认'});}
  checks++;return reply({pricing:{diagnosis:60,problem:20},version:2,configured:true});
 });
 h.context.location.hash='#pricing';h.ui.state.pricingData={pricing:{diagnosis:60,problem:15},version:1};
 h.element('#pricing-diagnosis').value='60';h.element('#pricing-problem').value='20';
 await h.ui.savePricing({preventDefault(){}});
 assert.equal(h.ui.state.pricingData.pricing.problem,15);assert.match(h.element('#content').innerHTML,/检查同步结果/);
 await h.ui.savePricing({preventDefault(){}});assert.equal(writes,1);
 await h.ui.checkPricing();assert.equal(checks,1);assert.equal(h.ui.state.pricingData.pricing.problem,20);assert.match(h.element('#content').innerHTML,/已同步小程序/);
});
test('service price errors do not claim success or replace the confirmed prices',async()=>{
 const h=harness(async()=>{throw Error('连接失败');});h.context.location.hash='#pricing';h.ui.state.pricingData={pricing:{diagnosis:60,problem:20},version:1};
 h.element('#pricing-diagnosis').value='60';h.element('#pricing-problem').value='25';await h.ui.savePricing({preventDefault(){}});
 assert.equal(h.ui.state.pricingData.pricing.problem,20);assert.match(h.element('#content').innerHTML,/连接失败/);assert.doesNotMatch(h.element('#content').innerHTML,/已同步小程序/);
});
test('an older pricing read cannot replace a newer version or clear its pending operation',async()=>{
 const reads=[];const h=harness(()=>new Promise(resolve=>reads.push(resolve)));h.context.location.hash='#pricing';
 h.ui.state.routeToken=1;const first=h.ui.loadPricing(1);
 h.ui.state.routeToken=2;const second=h.ui.loadPricing(2);
 reads[1](reply({pricing:{diagnosis:60,problem:20},version:2}));await second;
 h.ui.state.pricingPending={operationId:'latest'};
 reads[0](reply({pricing:{diagnosis:60,problem:15},version:1}));await first;
 assert.equal(h.ui.state.pricingData.version,2);assert.equal(h.ui.state.pricingPending.operationId,'latest');
});
