(function(root){
 'use strict';
 function createAuthClient({fetch:send,onAuthenticated=()=>{},setTimer=setTimeout,clearTimer=clearTimeout}){
  let current=null,generation=0,onLost=()=>{},timer;
  const ended=()=>Object.assign(new Error('登录状态已失效，请重新登录'),{status:401,sessionEnded:true});
  function invalidate(){generation++;current=null;clearTimer(timer);onLost();}
  function accept(session){if(!session||typeof session.username!=='string'||typeof session.csrfToken!=='string'||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now())throw ended();clearTimer(timer);generation++;current=session;timer=setTimer(invalidate,Math.max(0,session.expiresAt-Date.now()));return session;}
  async function request(url,options={}){
   if(!current)throw ended();const start=generation;
   const check=()=>{if(start!==generation||!current)throw ended();};
   const headers={...(options.headers||{})};if(['POST','PATCH'].includes(options.method))headers['X-CSRF-Token']=current.csrfToken;
   const response=await send(url,{...options,headers,cache:'no-store',credentials:'same-origin'});check();
   if(response.status===401){invalidate();throw ended();}
   return {ok:response.ok,status:response.status,async json(){const data=await response.json();check();return data;}};
  }
  return {
   async bootstrap({onSessionLost=()=>{}}={}){onLost=onSessionLost;const start=generation;const r=await send('/api/auth/session',{cache:'no-store',credentials:'same-origin'});const data=await r.json();if(start!==generation)throw ended();if(r.status===401){invalidate();return null;}if(!r.ok)throw Error(data.error||'登录服务暂时不可用');return accept(data);},
   async login(values){const start=generation;const r=await send('/api/auth/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});const data=await r.json();if(start!==generation)throw ended();if(!r.ok)throw Object.assign(new Error(data.error||'登录未成功'),{status:r.status});const session=accept(data);onAuthenticated(session);return session;},
   async logout(){try{const r=await request('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error('退出结果尚未确认，请稍后重试');}finally{invalidate();}},
   request,invalidate,epoch:()=>generation,session:()=>current,
  };
 }
 if(typeof module==='object'&&module.exports)module.exports={createAuthClient};
 if(!root?.document||!root.TEMPLATE_ADMIN_CONFIG?.authRequired)return;
 const document=root.document,area=document.querySelector('#admin-auth-root');
 let client;
 function loginView(message=''){
  document.body.classList.remove('admin-authenticated');area.hidden=false;
  area.innerHTML='<div class="admin-login-card"><div class="admin-login-mark">美</div><p class="eyebrow">小美妆主 · 运营管理</p><h1>管理员登录</h1><p class="muted">登录后管理模板、上下架和服务积分。</p><form id="admin-login-form"><label for="admin-username">管理员账号<input id="admin-username" name="username" autocomplete="username" required maxlength="64"></label><label for="admin-password">密码<input id="admin-password" name="password" type="password" autocomplete="current-password" required maxlength="128"></label><p id="admin-login-error" class="error" role="alert" hidden></p><button class="button primary" type="submit">登录管理后台</button></form><p class="muted">仅限授权管理员使用</p></div>';
  const form=area.querySelector('form'),error=area.querySelector('#admin-login-error');if(message){error.hidden=false;error.textContent=message;}
  form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button'),username=form.elements.username.value,password=form.elements.password.value;form.elements.password.value='';button.disabled=true;button.textContent='正在登录…';error.hidden=true;
   try{await client.login({username,password});}catch(e){if(form.isConnected){error.textContent=e.message;error.hidden=false;}}finally{if(form.isConnected){button.disabled=false;button.textContent='登录管理后台';}}
  });
 }
 function loggedIn(session){document.body.classList.add('admin-authenticated');area.hidden=true;area.replaceChildren();let controls=document.querySelector('#admin-user-controls');if(!controls){controls=document.createElement('div');controls.id='admin-user-controls';controls.className='admin-user-controls';document.querySelector('.topbar').append(controls);}controls.replaceChildren();const name=document.createElement('span');name.textContent=session.username;const exit=document.createElement('button');exit.className='button subtle';exit.textContent='退出登录';exit.addEventListener('click',async()=>{exit.disabled=true;try{await client.logout();}catch{loginView('退出未获云端确认，请重新登录后核对。');}});controls.append(name,exit);}
 client=createAuthClient({fetch:root.fetch.bind(root),onAuthenticated:session=>{loggedIn(session);root.dispatchEvent(new Event('admin-authenticated'));}});
 const bootstrap=client.bootstrap;
 client.bootstrap=async options=>{let session;try{session=await bootstrap({...options,onSessionLost:()=>{options?.onSessionLost?.();document.querySelector('#admin-user-controls')?.remove();loginView();}});}catch(error){loginView(error.message);throw error;}if(session)loggedIn(session);else loginView();return session;};
 root.TemplateAdminAuth=client;
})(typeof window==='undefined'?undefined:window);
