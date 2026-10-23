(() => {
  'use strict';
  const {recordKind,selectRecords,imageCountLabel,missingContent,typeNames}=window.TemplateLibraryModel;
  const $=selector=>document.querySelector(selector);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fileMode=location.protocol==='file:';
  const auth=window.TemplateAdminAuth||null;let authReady=false;
  const state={data:null,filters:{type:'all',source:'all',kind:'all',q:'',category:'all'},tab:'basic',detail:null,routeToken:0,editing:null,selected:new Set(),priceDrafts:{},bulkPrice:'',listResults:{},listBusy:false,loading:false};
  const kindName=kind=>kind==='published'?'已上架':kind==='offline'?'已下架':kind==='candidate'?'待审核模板':'设计参考';
  const bytes=n=>n>1024*1024?(n/1024/1024).toFixed(1)+' MB':Math.round(n/1024)+' KB';
  const canSync=()=>!fileMode && (!auth||auth.session()) && state.data?.cloud?.connected===true;
  const date=value=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'未记录';
  const assetURL=asset=>auth&&/^\/api\/templates\/[A-Za-z0-9_-]+\/assets\/(cover|\d+)$/.test(asset.url||'')?asset.url:fileMode?'../'+asset.path.split('/').map(encodeURIComponent).join('/'):'/files/'+asset.path.split('/').map(encodeURIComponent).join('/');
  const badge=record=>`<span class="badge ${escape(recordKind(record))}">${kindName(recordKind(record))}</span>`;
  const placeholder=type=>`<div class="placeholder"><div class="symbol">${({hair:'〰',makeup:'◌',portrait:'▧'})[type]||'▧'}</div><span>尚未存储参考图片</span></div>`;
  const picture=(asset,name,type)=>asset?`<img src="${assetURL(asset)}" alt="${escape(name+' · '+asset.role)}" loading="lazy">`:placeholder(type);
  const rows=pairs=>`<dl class="details-list">${pairs.map(([key,value])=>`<div><dt>${escape(key)}</dt><dd>${value?escape(value):'<span class="missing">尚未记录</span>'}</dd></div>`).join('')}</dl>`;
  const heading=(eyebrow,title,note,action='')=>`<div class="page-heading"><div><span class="eyebrow">${escape(eyebrow)}</span><h1>${escape(title)}</h1><p class="muted">${escape(note)}</p></div>${action}</div>`;
  const option=(value,label,selected)=>`<option value="${escape(value)}"${value===selected?' selected':''}>${escape(label)}</option>`;

  const sessionCurrent=version=>!auth||(version===auth.epoch()&&!!auth.session());
  const uncertain=error=>!!auth&&!error?.sessionEnded&&(!error?.status||error.status>=500||error.uncertain);
  const pendingInfo=(id,templateId)=>({pending:true,operationId:id,...(templateId?{templateId}:{}),message:'云端结果未确认，请检查同步结果；不要重复提交新修改'});
  function rememberPending(op){if(auth)state.onlinePending=[...(state.onlinePending||[]).filter(v=>v.operationId!==op.operationId),op];state.data.syncOperations=[...(state.data.syncOperations||[]).filter(v=>v.operationId!==op.operationId),op];}
  function forgetPending(id){state.onlinePending=(state.onlinePending||[]).filter(v=>v.operationId!==id);state.data.syncOperations=(state.data.syncOperations||[]).filter(v=>v.operationId!==id);}
  async function catalogData(){const data=await api('/api/catalog');if(auth)data.syncOperations=[...new Map([...(state.onlinePending||[]),...(data.syncOperations||[])].map(v=>[v.operationId,v])).values()];return data;}
  const sessionEnded=(error,version)=>!!auth&&(!sessionCurrent(version)||error?.sessionEnded);
  function clearOnlineState(){
    state.routeToken++;state.pricingRequest=(state.pricingRequest||0)+1;
    Object.assign(state,{data:null,detail:null,editing:null,selected:new Set(),priceDrafts:{},bulkPrice:'',listResults:{},listBusy:false,checkingSync:false,loading:false,saving:false,pricingBusy:false,pricingLoading:false,pricingData:null,pricingPending:null,pricingDraft:null,pricingError:'',pricingMessage:'',onlinePending:[],onlinePricing:null});
    $('#edit-form').querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=false);
    if($('#edit-dialog').open)$('#edit-dialog').close();
    $('#content').innerHTML='';$('#connection-banner').textContent='';$('#sync-operations').innerHTML='';$('#sync-operations').hidden=true;$('#global-error').hidden=true;$('#toast').hidden=true;$('#refresh').disabled=true;
    document.querySelectorAll('[data-count]').forEach(el=>el.textContent='—');
  }
  async function api(url,options={}) {
    const version=auth?.epoch();
    const response=await (auth?auth.request(url,options):fetch(url,{cache:'no-store',...options}));
    const data=await response.json().catch(error=>{if(error.sessionEnded)throw error;if(auth)throw Object.assign(new Error('云端响应格式异常，结果尚待核对'),{uncertain:true});return {error:'服务响应格式不正确'};});
    if(!sessionCurrent(version))throw Object.assign(new Error('登录状态已失效'),{status:401,sessionEnded:true});
    if(!response.ok) throw Object.assign(new Error(data.error||'读取失败，请启动 npm run admin 并使用控制台中的地址'),{status:response.status});
    return data;
  }
  function toast(message) {
    if(auth&&!auth.session())return;
    $('#toast').textContent=message;$('#toast').hidden=false;
    clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>$('#toast').hidden=true,3500);
  }
  function report(error) {
    if(error.sessionEnded)return;
    $('#global-error').textContent=error.message+'。资料未被替换为演示数据；可点击「刷新资料」重试。';
    $('#global-error').hidden=false;
  }
  function updateChrome() {
    if(!state.data)return;
    const records=state.data.records;
    document.querySelectorAll('[data-count]').forEach(el=>el.textContent=el.dataset.count==='all'?records.length:records.filter(r=>r.type===el.dataset.count).length);
    $('#material-count').textContent=state.data.materials.length;
    if($('#published-count'))$('#published-count').textContent=records.filter(r=>recordKind(r)==='published').length;
    $('#sidebar-mode').textContent=fileMode?'文件快照 · 只读':'本机文件服务 · 可保存';
    $('#connection-banner').classList.toggle('reference',fileMode);
    $('#connection-banner').textContent=fileMode
      ?'正在查看已保存资料的只读快照（修订 '+state.data.revision+'，'+date(state.data.updatedAt)+'）。图片来自本地文件；编辑请在项目目录运行 npm run admin。'
      :'已连接本机文件存储 · 列表与详情读取 catalog.json，保存会写入文件。尚未连接云端模板库，云端数量未核验。';
    if(state.data.cloud) {
      $('#connection-banner').textContent=state.data.cloud.connected
        ? '已连接云端模板库 · 上下架、积分和基本资料保存后直接同步小程序。'
        : state.data.cloud.error;
      $('#sidebar-mode').textContent=state.data.cloud.connected?'云端已连接':'云端未连接 · 仅查看';
    } else if(state.data.publication) $('#connection-banner').textContent='最近核验 '+state.data.publication.count+' 套已上架；当前为只读快照。';
    const pending=state.data.syncOperations||[];
    $('#sync-operations').hidden=!pending.length;
    $('#sync-operations').innerHTML=(pending.length>1?`<div class="sync-operation"><strong>${pending.length} 项修改待确认</strong><button class="button" data-check-all${state.listBusy||state.checkingSync||state.loading?' disabled':''}>检查全部同步结果</button></div>`:'')+pending.map(o=>`<div class="sync-operation"><span>${escape(state.data.records.find(r=>r.id===o.templateId)?.name||o.templateId||'模板')} · ${escape(o.message)}</span><button class="button" data-check-operation="${escape(o.operationId)}"${state.listBusy||state.checkingSync||state.loading?' disabled':''}>检查同步结果</button></div>`).join('');
    const batch=state.data.productionBatch;
    if(batch?.status==='blocked_insufficient_credits')$('#connection-banner').textContent+=' 本批 120 套主图已入库；标准图 '+batch.standardImages+'/'+batch.targetImages+' 张，'+batch.remainingImages+' 张侧背视图因 OpenRouter 余额不足待补，全部待审核。';
    if(!state.data.publication && batch?.status==='images_complete_pending_review')$('#connection-banner').textContent+=' 本批 '+batch.templates+' 套模板图片齐备：标准图 '+batch.standardImages+'/'+batch.targetImages+' 张，妆容局部图 '+batch.derivedMakeupCrops+' 张。全部待审核。';
  }
  async function load() {
    if(auth&&!authReady){try{const session=await auth.bootstrap({onSessionLost:clearOnlineState});authReady=true;if(!session)return;}catch(error){report(error);return;}}
    const authVersion=auth?.epoch();
    if(!sessionCurrent(authVersion))return;
    if(state.listBusy||state.checkingSync||state.loading||state.pricingBusy){toast('操作正在进行，请稍候再刷新');return;}
    if($('#edit-dialog').open){toast('请先保存或取消正在编辑的资料');return;}
    state.loading=true;$('#refresh').disabled=true;
    if(state.data){updateChrome();renderCurrentList();}
    $('#global-error').hidden=true;
    try {
      if(fileMode) {
        if(!window.TEMPLATE_LIBRARY_SNAPSHOT) throw new Error('没有找到已保存的资料快照，请启动本地后台');
        state.data=JSON.parse(JSON.stringify(window.TEMPLATE_LIBRARY_SNAPSHOT));
      } else state.data=await catalogData();
      if(state.data.schemaVersion!==1||!Array.isArray(state.data.records)) throw new Error('模板资料格式不正确');
      state.selected.clear();state.priceDrafts={};state.listResults={};
      updateChrome();await render();
    } catch(error){if(sessionEnded(error,authVersion))return;report(error);$('#content').innerHTML=auth?'<div class="empty"><h1>云端资料暂时无法读取</h1><p>请稍后刷新，或重新登录后再试。</p></div>':'<div class="empty"><h1>资料暂时无法读取</h1><p>请在项目目录运行 <code>npm run admin</code>，然后打开控制台中的本机地址。<br>直接双击 HTML 可以查看只读文件快照。</p></div>';}
    finally{if(!sessionCurrent(authVersion))return;state.loading=false;$('#refresh').disabled=false;if(state.data){updateChrome();renderCurrentList();}}
  }
  function setActive(page) {
  document.querySelectorAll('[data-type]').forEach(el=>el.classList.toggle('active',page==='library'&&el.dataset.type===state.filters.type));
    document.querySelectorAll('[data-page]').forEach(el=>el.classList.toggle('active',page===el.dataset.page));
  }
  function goLibrary(type) {
    if(type){state.selected.clear();state.filters.type=type;state.filters.category='all';}
    if(location.hash==='#library'||!location.hash) renderLibrary();
    else location.hash='library';
  }
  function renderLibrary() {
    state.detail=null;setActive('library');
    $('#breadcrumb').textContent='内容管理 / 模板库';
    const records=state.data.records;
    const sources=Object.fromEntries(records.map(r=>[r.source.group,r.source.label]));
    const reference=records.filter(r=>recordKind(r)==='reference').length;
    const candidates=records.filter(r=>recordKind(r)==='candidate').length;
    const categories=[...new Set(records.filter(r=>state.filters.type==='all'||r.type===state.filters.type).map(r=>r.category).filter(Boolean))];
    $('#content').innerHTML=heading('TEMPLATE LIBRARY',state.filters.type==='all'?'模板管理':typeNames[state.filters.type]+'模板管理','在列表直接调整上下架和积分；勾选多套模板可批量修改，同步后小程序生效。')+
      `<div class="summary"><div class="stat"><div class="label">已登记资料</div><div class="value">${records.length}</div><div class="note">同名但来源不同的记录分别保留</div></div><div class="stat"><div class="label">设计参考</div><div class="value">${reference}</div><div class="note">来自当前小程序与历史原型</div></div><div class="stat"><div class="label">待审核模板</div><div class="value">${candidates}</div><div class="note">已有生成图片，尚未审核发布</div></div><div class="stat"><div class="label">本地已确认正式上架</div><div class="value" id="published-count">${records.filter(r=>recordKind(r)==='published').length}</div><div class="note">以最近一次云端核验记录为准</div></div></div>`+
      `<div class="filters"><label class="search">搜索名称、风格或标签<input id="search" type="search" value="${escape(state.filters.q)}" placeholder="例如：豆沙、锁骨发、婚纱"></label><label>资料来源<select id="source-filter">${option('all','全部来源',state.filters.source)}${Object.entries(sources).map(([v,l])=>option(v,l,state.filters.source)).join('')}</select></label><label>内容性质<select id="kind-filter">${option('all','全部性质',state.filters.kind)}${option('reference','设计参考',state.filters.kind)}${option('candidate','待审核模板',state.filters.kind)}${option('published','已上架',state.filters.kind)}${option('offline','已下架',state.filters.kind)}</select></label><label>分类<select id="category-filter">${option('all','全部分类',state.filters.category)}${categories.map(c=>option(c,c,state.filters.category)).join('')}</select></label></div><div id="catalog-results"></div>`;
    renderCards();
  }
  function renderCards() {
    const records=visibleRecords(),eligible=records.filter(editableRecord),busy=state.listBusy||state.checkingSync||state.loading;
    for(const id of state.selected)if(!eligible.some(r=>r.id===id))state.selected.delete(id);
    const selected=state.selected.size,disabled=!canSync()||busy,allSelected=eligible.length>0&&eligible.every(r=>state.selected.has(r.id));
    const outcomes=Object.values(state.listResults),counts=status=>outcomes.filter(r=>r.status===status).length;
    $('#catalog-results').innerHTML=`<div class="results-bar"><span>显示 ${records.length} 条${state.filters.type==='all'?'':' · '+typeNames[state.filters.type]}</span><span>点击卡片查看图片、参数、步骤和来源</span></div>`+
      `<section class="batch-toolbar" aria-label="批量操作"><div class="batch-selection"><label class="check-label"><input type="checkbox" data-select-all${allSelected?' checked':''}${disabled||!eligible.length?' disabled':''}>全选当前筛选结果</label><strong>已选 ${selected} 项</strong><button class="button subtle" data-clear-selection${!selected||busy?' disabled':''}>清空选择</button></div><div class="batch-actions"><button class="button primary" data-bulk-status="published"${disabled||!selected?' disabled':''}>批量上架</button><button class="button" data-bulk-status="draft"${disabled||!selected?' disabled':''}>批量下架</button><label class="batch-price">统一积分<input type="number" min="1" max="100000" step="1" data-bulk-price value="${escape(state.bulkPrice)}" placeholder="20"${disabled?' disabled':''}></label><button class="button" data-apply-bulk-price${disabled||!selected?' disabled':''}>批量改价</button></div><p class="muted">${canSync()?'仅操作勾选的模板；切换筛选将清空选择。待同步模板暂不可重复修改。':'云端未连接，当前仅可查看。连接后可调整上下架和积分。'}</p></section>`+
      (outcomes.length?`<div class="batch-summary" role="status" aria-live="polite">${busy?'正在处理 · ':''}已同步 ${counts('completed')} 项 · 待确认 ${counts('pending')} 项 · 未修改 ${counts('skipped')} 项 · 失败 ${counts('failed')} 项</div>`:'')+
      (records.length?`<div class="catalog-grid">${records.map(r=>{
        const locked=disabled||!editableRecord(r),result=state.listResults[r.id],pending=(state.data.syncOperations||[]).some(o=>o.templateId===r.id),href='#template/'+encodeURIComponent(r.id);
        return `<article class="template-card${state.selected.has(r.id)?' selected':''}"><div class="card-select"><label class="check-label"><input type="checkbox" data-select-record="${escape(r.id)}" aria-label="选择${escape(r.name)}"${state.selected.has(r.id)?' checked':''}${locked?' disabled':''}>选择</label></div><a class="cover" href="${href}" aria-label="查看${escape(r.name)}的图片和详情">${picture(r.thumbnail||r.assets[0],r.name,r.type)}${r.assets[0]?`<span class="cover-caption">${escape(r.assets[0].role)}</span>`:''}</a><div class="card-body"><div class="card-top"><span class="type-label">${typeNames[r.type]}${r.category?' / '+escape(r.category):''}</span>${badge(r)}</div><a class="card-name" href="${href}">${escape(r.name)}</a><div class="card-desc">${escape(r.description||'原记录仅有基础字段，打开详情查看缺少的内容。')}</div><div class="card-controls"><label class="inline-price">积分<input type="number" min="1" max="100000" step="1" aria-label="${escape(r.name)}积分价格" data-list-price="${escape(r.id)}" value="${escape(state.priceDrafts[r.id]??r.publication?.cost??'')}"${locked?' disabled':''}></label><button class="button" data-save-price="${escape(r.id)}" aria-label="保存${escape(r.name)}积分价格"${locked?' disabled':''}>保存价格</button><button class="button ${r.publication?.status==='draft'?'primary':''}" data-list-status="${escape(r.id)}" data-status="${r.publication?.status==='published'?'draft':'published'}" aria-label="${r.publication?.status==='published'?'下架':'上架'}${escape(r.name)}"${locked?' disabled':''}>${r.publication?.status==='published'?'下架':'上架'}</button></div>${result||pending?`<p class="row-result ${escape(result?.status||'pending')}" role="status">${escape(result?.message||(pending?'修改待确认，当前仍显示原状态':''))}</p>`:''}<div class="card-bottom"><span>${escape(imageCountLabel(r))}</span><a href="${href}" class="card-link">查看详情 ↗</a></div></div></article>`;
      }).join('')}</div>`:
      (state.data.records.length?'<div class="empty"><h2>没有符合条件的模板资料</h2><p class="muted">可以清除搜索或放宽来源、分类筛选。</p><button class="button" id="clear-filters">清除筛选</button></div>':'<div class="empty"><h2>模板库已清空</h2><p class="muted">旧示例与测试候选已移除。存储、分类浏览和详情功能保留，等待新样板入库。</p></div>'));
  }
  function visibleRecords(){return selectRecords(state.data.records,state.filters).filter(r=>state.filters.category==='all'||r.category===state.filters.category);}
  function editableRecord(record){return canSync()&&['published','draft'].includes(record.publication?.status)&&Number.isSafeInteger(record.publication?.version)&&!(state.data.syncOperations||[]).some(o=>o.templateId===record.id);}
  function changeFilters(changes){state.filters={...state.filters,...changes};state.selected.clear();renderCards();}
  function setSelection(id,checked){
    if(state.listBusy||state.checkingSync||state.loading)return;
    if(checked&&visibleRecords().some(r=>r.id===id&&editableRecord(r)))state.selected.add(id);else state.selected.delete(id);
    renderCards();
  }
  function selectVisible(checked){
    if(state.listBusy||state.checkingSync||state.loading)return;
    state.selected.clear();if(checked)visibleRecords().filter(editableRecord).forEach(r=>state.selected.add(r.id));renderCards();
  }
  function renderCurrentList(){if((!location.hash||location.hash==='#library')&&$('#catalog-results'))renderCards();}
  function applySyncedRecord(record){
    const previous=state.data.records.find(r=>r.id===record.id);
    if(previous?.publication?.cost!==record.publication?.cost)delete state.priceDrafts[record.id];
    state.data.records=state.data.records.map(r=>r.id===record.id?record:r);state.selected.delete(record.id);
    if(state.detail?.id===record.id){state.detail=record;if(location.hash==='#template/'+encodeURIComponent(record.id)&&!$('#edit-dialog').open)renderDetail();}
  }
  async function runListAction(ids,changes){
    const authVersion=auth?.epoch();if(!sessionCurrent(authVersion))return;
    if(state.listBusy||state.checkingSync||state.loading)return;
    if(!canSync()){toast('请先连接云端后再修改');return;}
    if('cost' in changes&&(!Number.isSafeInteger(changes.cost)||changes.cost<1||changes.cost>100000)){toast('积分价格须为 1—100000 的整数');return;}
    const targets=[...new Set(ids)].map(id=>visibleRecords().find(r=>r.id===id)).filter(r=>r&&editableRecord(r)).map(r=>JSON.parse(JSON.stringify(r)));
    if(!targets.length){toast('请先勾选可修改的模板');return;}
    state.listBusy=true;state.listResults={};$('#refresh').disabled=true;updateChrome();renderCurrentList();
    try{
      for(const record of targets){
        if(Object.entries(changes).every(([key,value])=>record.publication[key]===value)){
          state.listResults[record.id]={status:'skipped',message:'当前值已一致，无需修改'};state.selected.delete(record.id);renderCurrentList();continue;
        }
        state.listResults[record.id]={status:'submitting',message:'正在提交云端修改…'};renderCurrentList();
        const requestId=crypto.randomUUID();
        try{
          const saved=await api('/api/templates/'+encodeURIComponent(record.id),{method:'PATCH',headers:{'Content-Type':'application/json','X-Template-Library':'local-admin'},body:JSON.stringify({revision:record.revision,expectedCloudVersion:record.publication.version,requestId,changes})});
          if(saved.pending){
            rememberPending({...saved,templateId:record.id});
            state.listResults[record.id]={status:'pending',message:'修改待确认，当前仍显示原状态'};state.selected.delete(record.id);
          }else{applySyncedRecord(saved);state.listResults[record.id]={status:'completed',message:saved.syncWarning||'已同步小程序'};}
        }catch(error){if(sessionEnded(error,authVersion))return;if(uncertain(error)){const op=pendingInfo(requestId,record.id);rememberPending(op);state.listResults[record.id]={status:'pending',message:op.message};}else state.listResults[record.id]={status:'failed',message:error.message+'；请刷新核对后再操作'};}
        updateChrome();renderCurrentList();
      }
    }finally{if(!sessionCurrent(authVersion))return;state.listBusy=false;$('#refresh').disabled=false;updateChrome();renderCurrentList();}
    toast((state.data.syncOperations||[]).length?(auth?'提交完成，请检查云端同步结果':'提交完成，请在微信开发者工具确认修改后检查同步结果'):'操作完成，请查看每项结果');
  }
  async function render() {
    if(!state.data)return;
    const token=++state.routeToken;
    const hash=location.hash.slice(1);
    if(hash.startsWith('template/')) {
      let id;
      try{id=decodeURIComponent(hash.slice(9));}catch(_){report(new Error('模板地址不正确'));return;}
      try {
        const record=fileMode?state.data.records.find(r=>r.id===id):await api('/api/templates/'+encodeURIComponent(id));
        if(token!==state.routeToken)return;
        if(!record)throw new Error('没有找到该模板资料');
        state.detail=record;state.tab='basic';renderDetail();
      } catch(error){if(token!==state.routeToken)return;report(error);$('#content').innerHTML='<a class="back" href="#library">← 返回模板库</a><div class="empty"><h2>该条资料无法读取</h2><p>请刷新模板库，确认记录仍存在。</p></div>';}
    }else if(hash==='pricing')await loadPricing(token);
    else if(hash==='materials')renderMaterials();
    else if(hash==='storage')renderStorage();
    else renderLibrary();
  }
  function renderPricing(){
    if(location.hash!=='#pricing')return;
    setActive('pricing');$('#breadcrumb').textContent='运营设置 / 服务定价';
    const data=state.pricingData,waiting=state.pricingPending,busy=state.pricingBusy||state.pricingLoading;
    const disabled=fileMode||!data||busy||waiting||state.pricingError;
    const prices=state.pricingDraft||data?.pricing||{};
    $('#content').innerHTML=heading('SERVICE PRICING','服务定价','管理分析服务每次消耗的积分。模板价格仍在模板列表中编辑。')+
      (fileMode?'<div class="notice">文件快照不支持服务定价，请使用本机管理后台。</div>':
      `<section class="panel service-pricing-panel"><h2>分析服务</h2><p class="muted">保存后同步小程序，新任务使用最新价格。已提交的任务沿用提交时确认的价格。</p>
      ${state.pricingError?`<div class="error" role="alert">${escape(state.pricingError)}。请点击「刷新资料」核对当前价格后再操作。</div>`:''}
      ${state.pricingLoading?'<p role="status">正在读取云端价格…</p>':''}
      ${data?`<div class="pricing-current">当前生效：面部分析 <strong>${escape(data.pricing.diagnosis)}</strong> 积分 · 妆后点评 <strong>${escape(data.pricing.problem)}</strong> 积分</div>
      <form id="service-pricing-form"><div class="form-grid"><label for="pricing-diagnosis">面部分析<input id="pricing-diagnosis" type="number" min="1" max="100000" step="1" required inputmode="numeric" value="${escape(prices.diagnosis)}"${disabled?' disabled':''}><span class="field-help">面部、五官、发型与色彩四张报告</span></label>
      <label for="pricing-problem">妆后点评<input id="pricing-problem" type="number" min="1" max="100000" step="1" required inputmode="numeric" value="${escape(prices.problem)}"${disabled?' disabled':''}><span class="field-help">仅提供妆后点评</span></label></div>
      <p class="muted">价格须为 1—100000 的整数，单位为积分。</p><button class="button primary" type="submit"${disabled?' disabled':''}>${busy?'正在同步…':'保存并同步小程序'}</button></form>`:''}
      ${waiting?`<div class="notice" role="status"><p>${escape(waiting.message)}</p><button class="button" data-check-pricing${busy?' disabled':''}>检查同步结果</button></div>`:''}
      ${state.pricingMessage?`<p class="pricing-success" role="status">${escape(state.pricingMessage)}</p>`:''}</section>`);
  }
  async function loadPricing(token){
    if(fileMode){renderPricing();return;}
    if(state.pricingBusy){renderPricing();return;}
    const request=(state.pricingRequest||0)+1;state.pricingRequest=request;
    state.pricingLoading=true;state.pricingError='';state.pricingMessage='';renderPricing();
    try{const data=await api('/api/service-pricing');if(request!==state.pricingRequest)return;state.pricingData=data;state.pricingPending=data.pending||(auth?state.onlinePricing:null)||null;state.pricingDraft=null;}
    catch(error){if(request===state.pricingRequest)state.pricingError=error.message;}
    finally{if(request===state.pricingRequest){state.pricingLoading=false;if(token===state.routeToken)renderPricing();}}
  }
  async function savePricing(event){
    const authVersion=auth?.epoch();if(!sessionCurrent(authVersion))return;
    event.preventDefault();if(fileMode||state.pricingBusy||state.pricingLoading||state.pricingPending||!state.pricingData||state.pricingError)return;
    const pricing={diagnosis:Number($('#pricing-diagnosis').value),problem:Number($('#pricing-problem').value)};
    if(Object.values(pricing).some(cost=>!Number.isSafeInteger(cost)||cost<1||cost>100000)){toast('积分价格须为 1—100000 的整数');return;}
    state.pricingDraft=pricing;state.pricingBusy=true;state.pricingMessage='';renderPricing();
    const requestId=crypto.randomUUID();
    try{
      const result=await api('/api/service-pricing',{method:'PATCH',headers:{'Content-Type':'application/json','X-Template-Library':'local-admin'},body:JSON.stringify({requestId,expectedVersion:state.pricingData.version,pricing})});
      if(result.pending){state.pricingPending=result;if(auth)state.onlinePricing=result;}
      else{if(auth)state.onlinePricing=null;state.pricingData=result;state.pricingDraft=null;state.pricingMessage='已同步小程序，新任务使用最新价格。';}
    }catch(error){if(sessionEnded(error,authVersion))return;if(uncertain(error)){state.onlinePricing=pendingInfo(requestId);state.pricingPending=state.onlinePricing;state.pricingError='';}else state.pricingError=error.message;}
    finally{if(!sessionCurrent(authVersion))return;state.pricingBusy=false;renderPricing();}
  }
  async function checkPricing(){
    const authVersion=auth?.epoch();if(!sessionCurrent(authVersion))return;
    if(state.pricingBusy||!state.pricingPending)return;
    const id=state.pricingPending.operationId;state.pricingBusy=true;state.pricingError='';renderPricing();
    try{
      const result=await api('/api/service-pricing/operations/'+encodeURIComponent(id)+'/check',{method:'POST',headers:{'Content-Type':'application/json','X-Template-Library':'local-admin'},body:'{}'});
      if(result.pending){state.pricingPending=result;if(auth)state.onlinePricing=result;}
      else{if(auth)state.onlinePricing=null;state.pricingData=result;state.pricingPending=null;state.pricingDraft=null;state.pricingMessage='已同步小程序，新任务使用最新价格。';}
    }catch(error){if(sessionEnded(error,authVersion))return;state.pricingError=error.message;}
    finally{if(!sessionCurrent(authVersion))return;state.pricingBusy=false;renderPricing();}
  }
  function detailBody(record) {
    if(state.tab==='source')return `<section class="panel"><h2>来源与存储</h2>${rows([['记录 ID',record.id],['资料修订',String(record.revision)],['来源',record.source.label],['来源文件',record.source.path],['原始编号',record.source.originalId],['原始状态',record.source.originalStatus],['来源说明',record.source.note],['本地入库',date(record.createdAt)],['最近修改',date(record.updatedAt)],['当前存储',state.data.storage.catalog]])}<div class="document-note">来源中的“已发布”、积分、成功率或试生成结果如属于原型，均保留为原始演示信息，不代表线上真实状态。上下架、积分与基本资料保存后同步云端；${auth?'整理备注保存在云端管理资料。':'整理备注仅保存在本地。'}</div><details><summary>查看原始来源记录</summary><pre>${escape(JSON.stringify(record.original,null,2))}</pre></details></section>`;
    if(state.tab==='plan')return `<section class="panel"><h2>结构化参数</h2>${record.parameters.length?rows(record.parameters):'<p class="missing">尚未存储结构化参数。</p>'}</section><section class="panel"><h2>操作步骤</h2>${record.steps.length?`<ol class="steps">${record.steps.map(step=>`<li>${escape(typeof step==='string'?step:JSON.stringify(step))}</li>`).join('')}</ol>`:`<p class="missing">${record.type==='portrait'?'原记录未存储逐镜头方案；写真不要求化妆／做发型教程。':'尚未存储操作步骤，不能当作完整教程交付。'}</p>`}</section><section class="panel"><h2>原有配色</h2>${record.palette.length?`<div class="tags">${record.palette.map(c=>`<span class="badge">${escape(c)}</span>`).join('')}</div><p class="muted">这里展示原记录的配色名称，未补造色值。</p>`:'<p class="missing">尚未存储配色方案。</p>'}</section><section class="panel"><h2>已存储的生成提示词</h2>${record.prompt?`<pre>${escape(record.prompt)}</pre>`:'<p class="missing">原记录未包含可复用生成提示词。</p>'}<p class="muted">本阶段仅查看已有内容，不执行生成。</p></section>${record.generationConfig?`<section class="panel"><h2>生成与换人配置</h2><pre>${escape(JSON.stringify(record.generationConfig,null,2))}</pre><p class="muted">换人配置必须经过实际验证；此处仅展示已保存方案，不自动调用接口。</p></section>`:''}${record.review.length?`<section class="panel"><h2>已有测试观察</h2><ul class="steps">${record.review.map(n=>`<li>${escape(n)}</li>`).join('')}</ul><p class="muted">来自已有的人工目测记录，不等同于正式质量验收。</p></section>`:''}`;
    return `<section class="panel"><h2>基本资料</h2>${rows([['类型',typeNames[record.type]],['分类',record.category],['简介',record.description],['输入要求',record.requirements],['允许变化',record.changeScope],['交付内容',record.output],['整理备注',record.notes]])}<div class="tags">${record.tags.map(t=>`<span class="badge">${escape(t)}</span>`).join('')||'<span class="missing">尚未记录标签</span>'}</div></section>`;
  }
  function renderDetail() {
    const r=state.detail;
    setActive('library');
    $('#breadcrumb').textContent='模板库 / '+typeNames[r.type]+' / '+r.name;
    const missing=missingContent(r);
    $('#content').innerHTML=`<a class="back" href="#library">← 返回模板列表</a>`+
      heading('TEMPLATE DETAILS',r.name,(r.publication?kindName(recordKind(r))+' · '+r.publication.cost+' 积分':r.source.label)+' · '+r.id,`<button id="edit-record" class="button primary"${fileMode?' disabled':state.data.cloud&&!canSync()?' disabled title="请先连接云端"':''}>${fileMode?'只读快照':'编辑资料与上架'}</button>`)+
      `<div class="detail-layout"><aside><div class="panel preview">${r.assets.length?r.assets.map(a=>`<div>${picture(a,r.name,r.type)}<div class="asset-note">${escape(a.role)} · ${bytes(a.bytes)}<br>${escape(a.note)}<br><a class="asset-link" href="${assetURL(a)}" target="_blank" rel="noopener">查看原图 ↗</a></div></div>`).join(''):placeholder(r.type)}</div><div class="panel">${badge(r)}<p class="muted">${r.publication?'当前'+kindName(recordKind(r))+' · '+r.publication.cost+' 积分；'+(auth?'生成配置以云端模板为准。':'生成模型为 Qwen Image 3.0。'):r.kind==='candidate'?'已有真实生成图片，尚未正式审核发布；实测观察与方案见「方案与步骤」。':'这是一条已保存在项目中的设计参考，不是可收费使用的正式模板。'}</p><div class="completeness">${missing.length?'待补充：'+escape(missing.join('、')):'基础字段已登记，仍需完成内容、素材与复现审核。'}</div></div></aside><div><div class="detail-tabs" role="tablist" aria-label="模板详情"><button class="tab ${state.tab==='basic'?'active':''}" role="tab" aria-selected="${state.tab==='basic'}" data-detail-tab="basic">基本资料</button><button class="tab ${state.tab==='plan'?'active':''}" role="tab" aria-selected="${state.tab==='plan'}" data-detail-tab="plan">方案与步骤</button><button class="tab ${state.tab==='source'?'active':''}" role="tab" aria-selected="${state.tab==='source'}" data-detail-tab="source">来源记录</button></div>${detailBody(r)}</div></div>`;
  }
  function renderMaterials() {
    setActive('materials');$('#breadcrumb').textContent='内容管理 / 素材与来源';
    $('#content').innerHTML=heading('ASSET INVENTORY','素材与来源','有图片不等于已有一套模板。这里单独展示尚未形成完整模板资料的素材。')+
      `<div class="notice">${state.data.materials.length} 项登记素材：历史封面与用户提供的整页参考截图。下方为实际文件预览，不计入模板套数。</div><div class="catalog-grid">${state.data.materials.map(m=>`<article class="template-card"><a class="cover" href="${assetURL(m)}" target="_blank" rel="noopener">${picture(m,m.name)}<span class="cover-caption">${escape(m.role)}</span></a><div class="card-body"><h3>${escape(m.name)}</h3><div class="card-desc">${escape(m.description)}</div><div class="material-meta">${escape(m.path)}<br>${bytes(m.bytes)}</div><a class="asset-link" href="${assetURL(m)}" target="_blank" rel="noopener">查看原图 ↗</a></div></article>`).join('')}</div><section class="panel material-exclusions"><h2>未作为通用模板导入的内容</h2><ul class="source-list">${state.data.excluded.map(e=>`<li>${escape(e.reason)}<br><code>${escape(e.path)}</code></li>`).join('')}</ul></section>`;
  }
  function renderStorage() {
    if(auth){setActive('storage');$('#breadcrumb').textContent='内容管理 / 存储与使用说明';$('#content').innerHTML=heading('CLOUD ADMIN','云端管理与操作说明','管理资料保存在 CloudBase，修改按云端版本校验。')+'<section class="panel"><h2>保存与同步</h2><p>模板上下架、积分与基本资料直接更新现有小程序业务集合；整理备注保存在独立管理集合。每次修改保留操作者及结果记录。</p><h2>结果待确认时</h2><p>先检查原操作结果，再刷新当前云端状态；不要重复点击提交。云端不可用时暂停编辑。</p><h2>登录与退出</h2><p>使用页头的退出登录结束会话。登录最长有效 8 小时；重新登录后再继续操作。</p></section>';return;}
    setActive('storage');$('#breadcrumb').textContent='内容管理 / 存储与使用说明';
    $('#content').innerHTML=heading('STORAGE & WORKFLOW','存储与使用说明','查看已保存资料、最近上架记录和本地编辑方式。')+
      `<div class="storage-grid"><section class="panel"><h2>资料存在哪里</h2>${rows([['模板资料',state.data.storage.catalog],['文件快照',state.data.storage.snapshot],['图片文件','引用项目现有图片路径，不重复复制原图'],['保存备份','catalog.json.bak 保留上一次资料'],['资料更新时间',date(state.data.updatedAt)]])}<p class="muted">JSON 文件是当前本地管理的资料来源。数据保存在磁盘，不是浏览器临时状态或 localStorage。</p></section><section class="panel"><h2>如何使用</h2><ol class="steps"><li>从左侧选择「写真」「妆容」或「发型」。</li><li>按来源、内容性质或关键词筛选。</li><li>点击卡片查看参考图、参数、步骤和来源。</li><li>点击「编辑资料」修改名称、分类、简介、标签或备注。</li><li>点击「保存到本地文件」，刷新或重启后仍可读取。</li></ol></section><section class="panel"><h2>开启可保存的本地后台</h2><p>在项目根目录运行：</p><pre>npm run admin</pre><p>然后打开 <a class="asset-link" href="http://127.0.0.1:8767/">本机后台 http://127.0.0.1:8767/</a>。</p><p class="muted">无需安装新依赖。仅绑定本机，不作为多人在线服务。直接双击 HTML 时读取已保存的只读快照；外部改 JSON 后运行 npm run templates:snapshot 更新文件快照。</p></section><section class="panel"><h2>本地与云端的边界</h2><p>现有工程已预留 <code>v3_templates</code>，旧服务另有 <code>makeup_templates</code>。</p><p>${state.data.publication?'最近已核验 '+state.data.publication.count+' 套模板上架，统一 '+state.data.publication.cost+' 积分。':'云端数量及发布状态尚未核验。'}</p><p class="muted">单人本地资料管理暂不增加数据库。多人协作、线上审核与小程序同步需要接入鉴权、数据库和受控素材存储后单独验收。</p></section></div><section class="panel"><h2>本阶段不执行模板生成</h2><p>旧生产方案与生成演示已归档。新后台不调用模型、不执行批量生产、不扣用户积分，也不会把本地记录直接发布到小程序。</p><p class="muted">下一阶段可以在已有模板资料结构上补充人工录入、素材关联、质量审核和生成能力。</p></section>`;
  }
  function openEdit() {
    if(fileMode||!state.detail||state.saving||state.listBusy||state.checkingSync||state.loading||(state.data.cloud&&!editableRecord(state.detail)))return;
    state.editing=JSON.parse(JSON.stringify(state.detail));
    const form=$('#edit-form');
    form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=false);
    for(const key of ['name','type','category','description','notes'])form.elements[key].value=state.editing[key]||'';
    form.elements.tags.value=state.editing.tags.join('，');
    if(form.elements.cost){form.elements.cost.value=state.editing.publication?.cost??20;form.elements.status.value=state.editing.publication?.status==='published'?'published':'draft';}
    $('#publication-fields').hidden=!state.data.cloud;
    $('#save-edit').textContent=state.data.cloud?'保存并同步小程序':'保存到本地文件';
    $('#edit-revision').textContent='当前修订 '+state.editing.revision;
    $('#edit-error').hidden=true;$('#save-edit').disabled=false;
    $('#edit-dialog').showModal();form.elements.name.focus();
  }
  async function saveEdit(event) {
    const authVersion=auth?.epoch();if(!sessionCurrent(authVersion))return;
    event.preventDefault();if(!state.editing||fileMode||state.saving||state.listBusy||state.checkingSync||state.loading)return;
    const form=event.currentTarget;
    const session=state.editing,route=location.hash;
    const changes=Object.fromEntries(['name','type','category','description','notes'].map(k=>[k,form.elements[k].value]));
    changes.tags=form.elements.tags.value.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
    if(state.data.cloud){
      if(!canSync()){toast('请先连接云端后再保存');return;}
      changes.cost=Number(form.elements.cost.value);changes.status=form.elements.status.value;
      if(!Number.isSafeInteger(changes.cost)||changes.cost<1||changes.cost>100000){$('#edit-error').textContent='积分价格须为 1—100000 的整数';$('#edit-error').hidden=false;return;}
      session.requestId=session.requestId||crypto.randomUUID();
    }
    state.saving=true;
    form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=true);
    $('#save-edit').textContent='正在保存…';$('#edit-error').hidden=true;
    let saved;
    try {
      saved=await api('/api/templates/'+encodeURIComponent(session.id),{method:'PATCH',headers:{'Content-Type':'application/json','X-Template-Library':'local-admin'},body:JSON.stringify({revision:session.revision,changes,...(state.data.cloud?{expectedCloudVersion:session.publication?.version,requestId:session.requestId}:{})})});
      if(saved.pending){
        rememberPending(saved);
        $('#edit-dialog').close();state.editing=null;updateChrome();toast(saved.message);saved=null;return;
      }
      state.data.records=state.data.records.map(r=>r.id===saved.id?saved:r);
      if(state.editing===session){
        $('#edit-dialog').close();state.editing=null;
        if(location.hash===route){state.detail=saved;renderDetail();}
      }
      updateChrome();toast(saved.syncWarning||(state.data.cloud?'已同步小程序':'资料已保存到本地文件，刷新后仍可读取'));
    }catch(error){if(sessionEnded(error,authVersion))return;if(uncertain(error)){rememberPending(pendingInfo(session.requestId,session.id));$('#edit-dialog').close();state.editing=null;updateChrome();toast('云端结果未确认，请检查同步结果');return;}if(state.editing===session){$('#edit-error').textContent=error.message;$('#edit-error').hidden=false;}}
    finally{
      if(!sessionCurrent(authVersion))return;
      state.saving=false;
      form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=false);
      $('#save-edit').textContent=state.data.cloud?'保存并同步小程序':'保存到本地文件';
    }
    if(saved){
      state.loading=true;$('#refresh').disabled=true;updateChrome();renderCurrentList();
      try{state.data=await catalogData();}
      catch(error){if(sessionEnded(error,authVersion))return;report(new Error('本次修改已保存，但列表刷新失败；请点击「刷新资料」重新读取'));}
      finally{if(!sessionCurrent(authVersion))return;state.loading=false;$('#refresh').disabled=false;updateChrome();renderCurrentList();}
    }
  }
  async function checkSync(operationId,button) {
    if(button.disabled||state.listBusy||state.checkingSync||state.loading)return;
    button.disabled=true;
    try{await checkAllSync([operationId]);}
    finally{button.disabled=false;}
  }
  async function checkAllSync(ids=(state.data.syncOperations||[]).map(o=>o.operationId)){
    const authVersion=auth?.epoch();if(!sessionCurrent(authVersion))return;
    if(state.listBusy||state.checkingSync||state.loading)return;
    state.checkingSync=true;$('#refresh').disabled=true;updateChrome();renderCurrentList();
    try{
      for(const id of ids){
        const op=(state.data.syncOperations||[]).find(o=>o.operationId===id);if(!op)continue;
        try{
          const result=await api('/api/sync-operations/'+encodeURIComponent(id)+'/check',{method:'POST',headers:{'Content-Type':'application/json','X-Template-Library':'local-admin'},body:'{}'});
          if(result.pending){state.listResults[op.templateId]={status:'pending',message:result.message};continue;}
          applySyncedRecord(result.record);forgetPending(id);
          state.listResults[op.templateId]={status:'completed',message:result.warning||'已同步小程序'};
        }catch(error){
          if(sessionEnded(error,authVersion))return;
          state.listResults[op.templateId]={status:'pending',message:error.message+'；请刷新资料核对当前状态'};
        }
        updateChrome();renderCurrentList();
      }
    }finally{if(!sessionCurrent(authVersion))return;state.checkingSync=false;$('#refresh').disabled=false;updateChrome();renderCurrentList();}
    toast(state.data.syncOperations.length?'已核对，仍有修改待确认，请完成确认后再检查':'同步结果已核对');
  }
  $('#sync-operations').addEventListener('click',event=>{
    const button=event.target.closest('[data-check-operation]');
    if(button?.dataset.checkOperation)checkSync(button.dataset.checkOperation,button);
    else if(event.target.closest('[data-check-all]'))checkAllSync();
  });
  document.querySelectorAll('[data-type]').forEach(el=>el.addEventListener('click',()=>{if(state.data)goLibrary(el.dataset.type);}));
  $('#refresh').addEventListener('click',load);
  $('#content').addEventListener('input',event=>{
    if(event.target.id==='search')changeFilters({q:event.target.value});
    if(event.target.dataset.listPrice)state.priceDrafts[event.target.dataset.listPrice]=event.target.value;
    if(event.target.matches('[data-bulk-price]'))state.bulkPrice=event.target.value;
  });
  $('#content').addEventListener('change',event=>{
    const key=({'source-filter':'source','kind-filter':'kind','category-filter':'category'})[event.target.id];
    if(key)changeFilters({[key]:event.target.value});
    if(event.target.dataset.selectRecord)setSelection(event.target.dataset.selectRecord,event.target.checked);
    if(event.target.matches('[data-select-all]'))selectVisible(event.target.checked);
  });
  $('#content').addEventListener('click',event=>{
    if(event.target.closest('[data-check-pricing]')){checkPricing();return;}
    const tab=event.target.closest('[data-detail-tab]');
    if(tab){state.tab=tab.dataset.detailTab;renderDetail();return;}
    if(event.target.closest('#edit-record'))openEdit();
    if(event.target.closest('#clear-filters')){state.selected.clear();state.filters={...state.filters,source:'all',kind:'all',q:'',category:'all'};renderLibrary();}
    if(event.target.closest('[data-clear-selection]'))selectVisible(false);
    const price=event.target.closest('[data-save-price]');
    if(price){const id=price.dataset.savePrice;runListAction([id],{cost:Number(state.priceDrafts[id]??state.data.records.find(r=>r.id===id)?.publication?.cost)});}
    const status=event.target.closest('[data-list-status]');if(status)runListAction([status.dataset.listStatus],{status:status.dataset.status});
    const bulk=event.target.closest('[data-bulk-status]');if(bulk)runListAction([...state.selected],{status:bulk.dataset.bulkStatus});
    if(event.target.closest('[data-apply-bulk-price]'))runListAction([...state.selected],{cost:Number(state.bulkPrice)});
  });
  $('#content').addEventListener('submit',event=>{if(event.target.id==='service-pricing-form')savePricing(event);});
  $('#content').addEventListener('error',event=>{
    if(event.target.tagName==='IMG'){const notice=document.createElement('div');notice.className='broken-image';notice.textContent='图片文件无法读取。请检查素材路径；未替换为演示图片。';event.target.replaceWith(notice);}
  },true);
  $('#cancel-edit').addEventListener('click',()=>{if(state.saving)return;$('#edit-dialog').close();state.editing=null;});
  $('#edit-dialog').addEventListener('cancel',event=>{if(state.saving)event.preventDefault();else state.editing=null;});
  $('#edit-form').addEventListener('submit',saveEdit);
  if(auth)window.addEventListener('admin-authenticated',()=>{load();});
  window.addEventListener('hashchange',()=>{render().catch(report);window.scrollTo({top:0,behavior:'instant'});});
  load();
})();
