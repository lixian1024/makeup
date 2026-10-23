const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){let page;const events=[];vm.runInNewContext(fs.readFileSync('miniprogram/pages/task/task.js','utf8'),{Page:p=>page=p,require:p=>p.endsWith('/share')?require('../miniprogram/utils/share'):p.includes('beauty-view')?require('../miniprogram/utils/beauty-view'):{showError:e=>{throw e;}},wx:{previewImage:o=>events.push(['preview',o.current,o.urls]),showLoading:()=>{},hideLoading:()=>{},showToast:()=>{},downloadFile:o=>{events.push(['download',o.url]);queueMicrotask(()=>o.success({statusCode:200,tempFilePath:'downloaded'}));return {abort(){}};},saveImageToPhotosAlbum:o=>{events.push(['save',o.filePath]);queueMicrotask(()=>o.success({}));},setClipboardData:async o=>events.push(['copy',o.data])}});page.setData=o=>Object.assign(page.data,o);return {page,events};}
test('changing report tabs previews and saves the selected image; color and old tasks retain text',async()=>{
 const {page,events}=fixture();page.renderTask({id:'t',type:'diagnosis',status:'completed',result:{imageUrl:'https://face',overall:{summary:'面部'},features:{summary:'五官'},color:{summary:'色彩'},reports:[{key:'overall',imageUrl:'https://face'},{key:'features',imageUrl:'https://features'}]}});
 page.tab({currentTarget:{dataset:{index:1}}});page.preview();await page.save();
 assert.equal(events[0][1],'https://features');assert.equal(events[1][1],'https://features');assert.equal(events[2][0],'save');
 page.tab({currentTarget:{dataset:{index:3}}});await page.save();assert.equal(JSON.parse(events[3][1]).summary,'色彩');
 page.renderTask({id:'old',type:'diagnosis',status:'completed',result:{overall:{summary:'旧文字'}}});page.tab({currentTarget:{dataset:{index:0}}});await page.save();assert.equal(JSON.parse(events[4][1]).summary,'旧文字');
});

test('color image and makeup review image preview and save the actual report rather than copying text',async()=>{
 const {page,events}=fixture();
 page.renderTask({id:'color',type:'diagnosis',status:'completed',result:{imageUrl:'https://face',color:{summary:'色彩'},reports:[{key:'color',imageUrl:'https://color'}]}});
 page.tab({currentTarget:{dataset:{index:3}}});page.preview();await page.save();
 assert.equal(events[0][1],'https://color');assert.equal(events[1][1],'https://color');assert.equal(events[2][0],'save');
 page.renderTask({id:'review',type:'problem',status:'completed',result:{imageUrl:'https://review',summary:'点评',good:[],improve:[]}});
 page.preview();await page.save();assert.equal(events[3][1],'https://review');assert.equal(events[4][1],'https://review');assert.equal(events[5][0],'save');
});

test('makeup review without an image never copies the hidden text report',async()=>{
 const {page,events}=fixture();
 page.renderTask({id:'old-review',type:'problem',status:'completed',result:{summary:'旧点评',good:[],improve:[]}});
 await page.save();
 assert.deepEqual(events,[]);
});
