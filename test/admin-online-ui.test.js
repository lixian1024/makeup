const test=require('node:test'),assert=require('node:assert/strict');
const {createAuthClient}=require('../admin/public/admin-auth');
const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
const session={username:'owner',csrfToken:'csrf-test',expiresAt:Date.now()+100000};
test('session bootstrap, login and CSRF requests keep credentials out of persistent browser storage',async()=>{
 const calls=[];const auth=createAuthClient({fetch:async(url,options={})=>{calls.push({url,options});return response(200,session);},setTimer:()=>0,clearTimer:()=>{}});
 assert.equal((await auth.bootstrap({})).username,'owner');await auth.request('/api/templates/a',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(calls[1].options.headers['X-CSRF-Token'],'csrf-test');assert.equal(calls[1].options.credentials,'same-origin');let lost=0;await auth.bootstrap({onSessionLost:()=>lost++});await auth.logout();assert.equal(lost,1);await assert.rejects(auth.request('/api/catalog'),{status:401});
});
test('expired or revoked sessions clear state once and reject late network replies',async()=>{
 let finish,lost=0;const auth=createAuthClient({fetch:async url=>url==='/api/auth/session'?response(200,session):new Promise(resolve=>finish=resolve),setTimer:()=>0,clearTimer:()=>{}});await auth.bootstrap({onSessionLost:()=>lost++});const request=auth.request('/api/catalog');auth.invalidate();finish(response(200,{records:['secret']}));await assert.rejects(request,e=>e.sessionEnded===true);assert.equal(lost,1);
});
test('logout while a JSON body is being parsed cannot expose previous session data',async()=>{
 let finish;const auth=createAuthClient({fetch:async url=>url==='/api/auth/session'?response(200,session):{ok:true,status:200,json:()=>new Promise(resolve=>finish=resolve)},setTimer:()=>0,clearTimer:()=>{}});await auth.bootstrap({});const r=await auth.request('/api/templates/a'),data=r.json();auth.invalidate();finish({name:'old private data'});await assert.rejects(data,e=>e.sessionEnded===true);
});
test('401 invalidates the session and a previous-session response cannot overwrite a new login',async()=>{
 let oldFinish;const auth=createAuthClient({fetch:async url=>url==='/api/auth/session'||url==='/api/auth/login'?response(200,session):url==='/api/fail'?response(401,{error:'expired'}):new Promise(resolve=>oldFinish=resolve),setTimer:()=>0,clearTimer:()=>{}});await auth.bootstrap({});const old=auth.request('/api/catalog');await assert.rejects(auth.request('/api/fail'),{status:401});await auth.login({username:'owner',password:'not-a-real-credential'});oldFinish(response(200,{name:'old'}));await assert.rejects(old,e=>e.sessionEnded===true);assert.equal(auth.session().username,'owner');
});
const fs=require('node:fs'),vm=require('node:vm');
function harness(send){
 const elements=new Map();const el=k=>{if(!elements.has(k))elements.set(k,{innerHTML:'',textContent:'',disabled:false,hidden:false,open:false,classList:{toggle(){}},addEventListener(){},close(){this.open=false;},showModal(){this.open=true;},focus(){}});return elements.get(k);};
 const form=el('#edit-form');form.elements=Object.fromEntries(['name','type','category','description','notes','tags','cost','status'].map(k=>[k,{value:'',focus(){}}]));form.querySelectorAll=()=>Object.values(form.elements);
 let generation=1,active=true;const auth={epoch:()=>generation,session:()=>active?session:null,bootstrap:async()=>session,request:send};
 const context={window:{TemplateLibraryModel:require('../prototype_v4/template-library-model'),TemplateAdminAuth:auth,addEventListener(){}},document:{querySelector:el,querySelectorAll:()=>[]},location:{protocol:'http:',hash:'#library'},fetch:send,Intl,crypto:require('node:crypto'),setTimeout:()=>0,clearTimeout(){}};
 const source=fs.readFileSync(require('node:path').join(__dirname,'../prototype_v4/template-library.js'),'utf8').replace('  load();\n})();','  window.testUI={state,load,saveEdit,openEdit,runListAction,clearOnlineState,savePricing,loadPricing,checkPricing};\n})();');
 vm.runInNewContext(source,context);const ui=context.window.testUI;
 const record={id:'a',revision:1,name:'fixture',type:'hair',category:'',tags:[],description:'',notes:'',parameters:[],steps:[],palette:[],review:[],source:{label:'cloud',group:'cloud'},assets:[],publication:{status:'published',cost:20,version:1}};
 ui.state.data={schemaVersion:1,records:[record],materials:[],cloud:{connected:true},storage:{}};ui.state.detail=record;
 return {ui,el,form,location:context.location,resume:()=>{generation++;active=true;ui.state.data={schemaVersion:1,records:[record],materials:[],cloud:{connected:true},storage:{}};ui.state.detail=record;},expire:()=>{generation++;active=false;ui.clearOnlineState();},data:()=>({schemaVersion:1,records:[record],materials:[],cloud:{connected:true},storage:{}})};
}
test('online catalog response arriving after logout cannot restore cleared management state',async()=>{
 let finish;const h=harness(()=>new Promise(resolve=>finish=resolve));const pending=h.ui.load();await new Promise(setImmediate);h.expire();finish(response(200,h.data()));await pending;assert.equal(h.ui.state.data,null);assert.equal(h.el('#content').innerHTML,'');
});
test('an old PATCH response after logout cannot restore detail, edits or batch selection',async()=>{
 let finish;const h=harness(()=>new Promise(resolve=>finish=resolve));h.context=undefined;h.ui.openEdit();h.form.elements.cost.value='30';h.form.elements.status.value='draft';const pending=h.ui.saveEdit({preventDefault(){},currentTarget:h.form});h.expire();finish(response(200,{...h.data().records[0],revision:2}));await pending;assert.equal(h.ui.state.data,null);assert.equal(h.ui.state.detail,null);assert.equal(h.ui.state.editing,null);assert.equal(h.ui.state.selected.size,0);
});
test('a transport-lost template write retains its operation ID through catalog refresh',async()=>{
 let sent;const h=harness(async(url,opt={})=>{if(opt.method==='PATCH'){sent=JSON.parse(opt.body);throw new TypeError('connection lost after send');}return response(200,h.data());});
 await h.ui.runListAction(['a'],{cost:30});assert.equal(h.ui.state.listResults.a.status,'pending');assert.equal(h.ui.state.data.syncOperations[0].operationId,sent.requestId);await h.ui.load();assert.equal(h.ui.state.data.syncOperations[0].operationId,sent.requestId);
});
test('pricing response loss retains an operation check while navigating and reloading prices',async()=>{
 let sent;const h=harness(async(url,opt={})=>{if(opt.method==='PATCH'){sent=JSON.parse(opt.body);throw new TypeError('connection lost');}return response(200,{pricing:{diagnosis:60,problem:20},version:0});});
 h.location.hash='#pricing';h.ui.state.pricingData={pricing:{diagnosis:60,problem:20},version:0};h.el('#pricing-diagnosis').value='65';h.el('#pricing-problem').value='25';await h.ui.savePricing({preventDefault(){}});assert.equal(h.ui.state.pricingPending.operationId,sent.requestId);await h.ui.loadPricing(h.ui.state.routeToken);assert.equal(h.ui.state.pricingPending.operationId,sent.requestId);
});
test('a new session can edit all controls after the previous session expired mid-save',async()=>{
 let finish;const h=harness(()=>new Promise(resolve=>finish=resolve));h.ui.openEdit();h.form.elements.cost.value='30';h.form.elements.status.value='draft';const old=h.ui.saveEdit({preventDefault(){},currentTarget:h.form});assert.equal(h.form.elements.name.disabled,true);h.expire();finish(response(200,{...h.data().records[0],revision:2}));await old;h.resume();h.ui.openEdit();assert.equal(h.form.elements.name.disabled,false);assert.equal(h.form.elements.cost.disabled,false);
});
