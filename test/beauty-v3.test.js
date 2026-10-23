const test = require("node:test");
const assert = require("node:assert/strict");
const { createEngine } = require("../cloudfunctions/beautyV3/domain");
const {
  validateResult,
  ownedInput,
} = require("../cloudfunctions/beautyV3/contracts");

// This serialized in-memory store replaces CloudBase only; domain transitions are real.
function fixture() {
  const rows = new Map();
  let chain = Promise.resolve();
  let now = 1000000;
  const key = (c, id) => `${c}/${id}`;
  rows.set(key("users", "alice"), { status: "active", phoneVerified:true, nickname: "小美" });
  rows.set(key("v3_profiles", "alice"), { gender: "女", preferences: [] });
  rows.set(key("v3_templates", "hair1"), {
    id: "hair1",
    type: "hair",
    name: "空气刘海",
    status: "published",
    version: 1,
    cost: 20,
    cover: "/hair.jpg",
    prompt: "轻盈刘海",
    stepsRequired: true,
  });
  const repo = {
    get: async (c, id) => structuredClone(rows.get(key(c, id)) || null),
    put: async (c, id, v) => rows.set(key(c, id), structuredClone(v)),
    list: async (c, where) =>
      Array.from(rows)
        .filter(
          ([k, v]) =>
            k.startsWith(c + "/") &&
            Object.entries(where).every(([k, x]) => v[k] === x),
        )
        .map(([, v]) => structuredClone(v)),
    transaction(fn) {
      const next = chain.then(() => fn(repo));
      chain = next.catch(() => {});
      return next;
    },
  };
  const provider = {
    ready: () => true,
    check: async () => ({ passed: true, message: "照片可用" }),
    generate: async () => ({
      imageFileID: "cloud://test/result.jpg",
      steps: [{ title: "整理刘海", action: "分区吹整" }],
    }),
    tutorial: async () => ({summary:'教程',steps:[{title:'整理刘海',action:'分区吹整'}]}),
    remove: async () => {},
    url: async (id) => id,
  };
  const engine = createEngine({
    repo,
    provider,
    clock: () => now,
    pricing: { diagnosis: 30, problem: 10 },
    id: () => "token1",
  });
  const call = (action, data = {}) => engine("alice", { action, ...data });
  const photo = "cloud://env.bucket/beauty-inputs/alice/photo.jpg";
  const checked = () =>
    call("checkPhoto", {
      fileID: photo,
      type: "hair",
      templateId: "hair1",
      consented: true,
    });
  const submit = async (extra = {}) => {
    const check = await checked();
    return call("createTask", {
      requestId: "r1",
      checkId: check.id,
      expectedCost: 20,
      ...extra,
    });
  };
  return {
    repo,
    provider,
    engine,
    call,
    rows,
    photo,
    checked,
    submit,
    advance: (ms) => (now += ms),
  };
}

function layeredDiagnosis(taskId){
 const reports=['overall','features','hair','color'].map(key=>({key,title:key,imageFileID:`cloud://env.bucket/beauty-results/alice/${taskId}-${key}.png`}));
 return {reportVersion:'layered-v2',overall:{summary:'总体观察',items:[{title:'建议',detail:'保留可见线条'}]},features:{summary:'五官观察',items:[{title:'眉眼',detail:'原照可见'}]},hair:{summary:'头发观察',items:[{title:'发顶',detail:'原照可见'}]},color:{summary:'色彩倾向参考',recommended:[{name:'灰蓝',hex:'#8899aa'}]},reports,imageFileID:reports[0].imageFileID};
}
test('service settings and photo checks read current cloud pricing without restarting the engine',async()=>{
 const f=fixture();
 await f.repo.put('v3_settings','service-pricing',{version:1,pricing:{diagnosis:60,problem:20}});
 assert.deepEqual((await f.call('settings')).pricing,{diagnosis:60,problem:20});
 const checked=await f.call('checkPhoto',{fileID:f.photo,type:'problem',mode:'after',consented:true});
 assert.equal(checked.cost,20);
 await f.repo.put('v3_settings','service-pricing',{version:2,pricing:{diagnosis:65,problem:25}});
 assert.deepEqual((await f.call('settings')).pricing,{diagnosis:65,problem:25});
 await assert.rejects(f.call('createTask',{checkId:checked.id,requestId:'old-price',expectedCost:20}),/变化|变更/);
 assert.equal((await f.call('account')).wallet.available,100);
 const fresh=await f.call('checkPhoto',{fileID:f.photo,type:'problem',mode:'after',consented:true});
 const task=await f.call('createTask',{checkId:fresh.id,requestId:'new-price',expectedCost:25});
 assert.equal(task.cost,25);
 assert.equal((await f.call('account')).wallet.held,25);
});
test('invalid stored service prices stop billing and client requests cannot change prices',async()=>{
 const f=fixture();
 await f.repo.put('v3_settings','service-pricing',{version:1,pricing:{diagnosis:60,problem:0}});
 await assert.rejects(f.call('checkPhoto',{fileID:f.photo,type:'problem',mode:'after',consented:true}),/定价/);
 await assert.rejects(f.call('setPricing',{pricing:{diagnosis:1,problem:1}}));
 assert.equal((await f.call('account')).wallet.available,100);
});
async function submitDiagnosis(f){
 const check=await f.call('checkPhoto',{fileID:f.photo,type:'diagnosis',consented:true});
 return f.call('createTask',{requestId:'diagnosis-r1',checkId:check.id,expectedCost:30});
}
test('layered diagnosis exposes four refreshed image links, charges once and deletes all report files',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);f.provider.url=async file=>'https://storage.example/'+encodeURIComponent(file);
 f.provider.generate=async t=>layeredDiagnosis(t.id);
 const task=await submitDiagnosis(f),done=await f.call('runTask',{id:task.id});
 assert.equal(done.result.reports.length,4);assert.ok(done.result.reports.every(r=>r.imageUrl?.startsWith('https://storage.example/')));
 await f.call('runTask',{id:task.id});assert.equal((await f.call('account')).wallet.spent,30);
 const files=done.result.reports.map(r=>r.imageFileID);await f.call('deleteTask',{id:task.id});
 assert.ok(files.every(file=>removed.includes(file)));assert.equal((await f.call('getTask',{id:task.id})).result,null);
});
test('a diagnosis that finishes after timeout refunds once and reclaims all four uncommitted reports',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);let release;
 f.provider.generate=t=>new Promise(resolve=>release=()=>resolve(layeredDiagnosis(t.id)));
 const task=await submitDiagnosis(f),pending=f.call('runTask',{id:task.id});await new Promise(setImmediate);
 f.advance(61000);assert.equal((await f.call('getTask',{id:task.id})).status,'failed');release();await pending;
 assert.equal((await f.call('account')).wallet.available,100);
 assert.ok(layeredDiagnosis(task.id).reports.every(r=>removed.includes(r.imageFileID)));
});

test("registration grant happens once even with concurrent account reads", async () => {
  const f = fixture();
  const a = await Promise.all([f.call("account"), f.call("account")]);
  assert.equal(a[0].wallet.available, 100);
  assert.equal(a[1].wallet.available, 100);
});
test("duplicate concurrent submit holds points only once", async () => {
  const f = fixture();
  const check = await f.checked();
  const [a, b] = await Promise.all([
    f.call("createTask", {
      requestId: "same",
      checkId: check.id,
      expectedCost: 20,
    }),
    f.call("createTask", {
      requestId: "same",
      checkId: check.id,
      expectedCost: 20,
    }),
  ]);
  assert.equal(a.id, b.id);
  const { wallet } = await f.call("account");
  assert.equal(wallet.available, 80);
  assert.equal(wallet.held, 20);
});
test("photo ownership uses path segments rather than substring matching", () => {
  assert.equal(
    ownedInput("cloud://env.bucket/beauty-inputs/alice/p.jpg", "alice"),
    true,
  );
  assert.equal(
    ownedInput("cloud://env.bucket/beauty-inputs/bob/alice.jpg", "alice"),
    false,
  );
  assert.equal(
    ownedInput("cloud://env.bucket/beauty-inputs/alice/../bob/p.jpg", "alice"),
    false,
  );
});
test("rejects another user photo before checking", async () => {
  const f = fixture();
  await assert.rejects(
    f.call("checkPhoto", {
      fileID: "cloud://env/beauty-inputs/bob/p.jpg",
      type: "hair",
      templateId: "hair1",
      consented: true,
    }),
    /照片/,
  );
});
test("insufficient balance never creates a task", async () => {
  const f = fixture();
  await f.call("account");
  await f.repo.put("v3_wallets", "alice", { available: 5, held: 0, spent: 0 });
  await assert.rejects(f.submit(), /积分不足/);
  assert.equal((await f.repo.list("v3_tasks", { openid: "alice" })).length, 0);
});
test("changed template price requires reconfirmation without a hold", async () => {
  const f = fixture();
  const c = await f.checked();
  const t = await f.repo.get("v3_templates", "hair1");
  t.cost = 25;
  await f.repo.put("v3_templates", "hair1", t);
  await assert.rejects(
    f.call("createTask", { requestId: "r1", checkId: c.id, expectedCost: 20 }),
    /变更|变化/,
  );
  assert.equal((await f.call("account")).wallet.available, 100);
});
test("expired photo check cannot start a paid task", async () => {
  const f = fixture();
  const c = await f.checked();
  f.advance(21 * 60 * 1000);
  await assert.rejects(
    f.call("createTask", { requestId: "r1", checkId: c.id, expectedCost: 20 }),
    /过期/,
  );
});
test("successful task consumes hold and returns complete result", async () => {
  const f = fixture();
  const task = await f.submit();
  await f.call("runTask", { id: task.id });
  await f.call("runTutorial", { id: task.id });
  const done = await f.call("getTask", { id: task.id });
  assert.equal(done.status, "completed");
  assert.equal(done.result.steps[0].title, "整理刘海");
  const { wallet } = await f.call("account");
  assert.deepEqual([wallet.available, wallet.held, wallet.spent], [80, 0, 20]);
});
test('image is returned before tutorial work and held points settle only after tutorial',async()=>{
 const f=fixture();let calls=0;
 f.provider.tutorial=async()=>{calls++;return {steps:[{title:'梳理',action:'整理发丝'}]};};
 const task=await f.submit(),image=await f.call('runTask',{id:task.id});
 assert.equal(image.status,'image_ready');assert.equal(image.result.steps.length,0);assert.ok(image.result.imageUrl);assert.equal(calls,0);
 assert.equal((await f.call('account')).wallet.held,20);
 assert.equal((await f.repo.get('v3_tasks',task.id)).fileID,f.photo);
 const done=await f.call('runTutorial',{id:task.id});
 assert.equal(done.status,'completed');assert.equal(calls,1);assert.equal(done.result.steps[0].title,'梳理');
 assert.ok(done.revision>image.revision);assert.equal((await f.call('account')).wallet.spent,20);
});
test('an uncertain image publication response never deletes a committed image or its pending tutorial input',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);
 const task=await f.submit();const original=f.repo.transaction.bind(f.repo);let interrupted=false;
 f.repo.transaction=async fn=>{const result=await original(fn);if(result?.status==='image_ready'&&!interrupted){interrupted=true;throw new Error('commit response lost');}return result;};
 const result=await f.call('runTask',{id:task.id});
 assert.equal(result.status,'image_ready');assert.ok(result.result.imageUrl);assert.equal(removed.length,0);
 assert.equal((await f.call('account')).wallet.held,20);
});
test('temporary image URL failure retains the image stage and held points',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);
 const task=await f.submit();f.provider.url=async()=>{throw new Error('临时链接失败');};
 await assert.rejects(f.call('runTask',{id:task.id}),/临时链接/);
 const stored=await f.repo.get('v3_tasks',task.id);
 assert.equal(stored.status,'image_ready');assert.ok(stored.result.imageFileID);assert.equal(removed.length,0);
 assert.equal((await f.call('account')).wallet.held,20);
});
test('concurrent tutorial requests make one model call and cannot cancel or delete held image work',async()=>{
 const f=fixture();let complete,calls=0;
 f.provider.tutorial=()=>{calls++;return new Promise(resolve=>complete=resolve);};
 const task=await f.submit();await f.call('runTask',{id:task.id});
 const pending=f.call('runTutorial',{id:task.id});await new Promise(setImmediate);
 await f.call('runTutorial',{id:task.id});
 await assert.rejects(f.call('cancelTask',{id:task.id}),/执行|教程/);
 await assert.rejects(f.call('deleteTask',{id:task.id}),/结束|教程/);
 assert.equal(calls,1);complete({steps:[{title:'梳理',action:'整理'}]});await pending;
 await f.call('runTutorial',{id:task.id});assert.equal(calls,1);
});
test('tutorial failure preserves the image, refunds once and never auto-retries paid work',async()=>{
 const f=fixture(),removed=[];let calls=0;
 f.provider.remove=async file=>removed.push(file);
 f.provider.tutorial=async()=>{calls++;throw new Error('教程超时');};
 const task=await f.submit();await f.call('runTask',{id:task.id});
 const failed=await f.call('runTutorial',{id:task.id});
 assert.equal(failed.status,'failed');assert.ok(failed.result.imageUrl);assert.equal(failed.tutorial.status,'failed');
 await f.call('runTutorial',{id:task.id});await f.engine.cleanup();
 assert.equal(calls,1);assert.ok(!removed.includes(failed.result.imageFileID));
 const {wallet}=await f.call('account');assert.deepEqual([wallet.available,wallet.held,wallet.spent],[100,0,0]);
});
test('timer completes a queued tutorial after the page leaves, preserving input until it runs',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);
 const task=await f.submit();await f.call('runTask',{id:task.id});
 assert.ok(!removed.includes(f.photo));
 await f.engine.cleanup();const done=await f.call('getTask',{id:task.id});
 assert.equal(done.status,'completed');assert.ok(removed.includes(f.photo));
});
test('late tutorial cannot overwrite a recovered image, refund or deletion',async()=>{
 const f=fixture();let complete;
 f.provider.tutorial=()=>new Promise(resolve=>complete=resolve);
 const task=await f.submit();await f.call('runTask',{id:task.id});
 const pending=f.call('runTutorial',{id:task.id});await new Promise(setImmediate);
 f.advance(61000);const failed=await f.call('getTask',{id:task.id});
 assert.equal(failed.status,'failed');assert.ok(failed.result.imageUrl);
 await f.call('deleteTask',{id:task.id});complete({steps:[{title:'梳理',action:'整理'}]});
 assert.equal((await pending).status,'deleted');assert.equal((await f.call('account')).wallet.spent,0);
});
test("provider failure refunds exactly once across retries", async () => {
  const f = fixture();
  f.provider.generate = async () => {
    throw new Error("生成服务超时");
  };
  const task = await f.submit();
  await f.call("runTask", { id: task.id });
  await f.call("runTask", { id: task.id });
  const { wallet } = await f.call("account");
  assert.deepEqual([wallet.available, wallet.held, wallet.spent], [100, 0, 0]);
});
test("cancelling queued task twice refunds only once", async () => {
  const f = fixture();
  const task = await f.submit();
  await f.call("cancelTask", { id: task.id });
  await f.call("cancelTask", { id: task.id });
  assert.equal((await f.call("account")).wallet.available, 100);
});
test("task result cannot be read by another account", async () => {
  const f = fixture();
  const task = await f.submit();
  await f.repo.put("users", "bob", { status: "active", phoneVerified:true });
  await assert.rejects(
    f.engine("bob", { action: "getTask", id: task.id }),
    /无权|不存在/,
  );
});
test("login no longer requires service scope or a gender selection", async () => {
  const f = fixture();
  await f.call("updateProfile", {
    profile: { gender: "其他", heightCm: 165, weightKg: 50, preferences: [] },
  });
  assert.ok((await f.checked()).id);
  assert.equal((await f.call("account")).wallet.available, 100);
});
test("missing configured provider prevents paid submission", async () => {
  const f = fixture();
  const check = await f.checked();
  f.provider.ready = () => false;
  await assert.rejects(
    f.call("createTask", {
      requestId: "r1",
      checkId: check.id,
      expectedCost: 20,
    }),
    /配置/,
  );
});
test("incomplete image or report cannot count as successful delivery", () => {
  assert.throws(
    () => validateResult("hair", { imageFileID: "cloud://result", steps: [] }),
    /步骤/,
  );
  assert.throws(
    () =>
      validateResult("diagnosis", {
        overall: { summary: "摘要" },
        features: {},
        hair: {},
      }),
    /模块|报告/,
  );
});
test("client forged quantitative facial measurements are not accepted from language output", () => {
  const r = validateResult("diagnosis", {
    overall: { summary: "轮廓柔和" },
    features: {
      summary: "轮廓清晰",
      items: [{ title: "额头", detail: "较饱满" }],
      ratios: [{ name: "三庭", value: "32:34:34" }],
    },
    hair: {
      summary: "发顶平整",
      items: [{ title: "发顶", detail: "可增加蓬松" }],
    },
    color: {
      summary: "柔和冷调倾向",
      recommended: [{ name: "灰蓝", hex: "#8899aa" }],
      avoid: [],
      confidence: "参考",
    },
  });
  assert.equal(r.features.ratios.length, 0);
});

test("stale processing task returns held points and cannot later charge again", async () => {
  const f = fixture();
  const task = await f.submit();
  await f.repo.put("v3_tasks", task.id, {
    ...(await f.repo.get("v3_tasks", task.id)),
    status: "processing",
  });
  f.advance(11 * 60 * 1000);
  assert.equal((await f.call("getTask", { id: task.id })).status, "failed");
  await f.call("runTask", { id: task.id });
  assert.equal((await f.call("account")).wallet.available, 100);
});

test("cleanup recovers expired processing work without page visits and refunds only once", async () => {
  const f = fixture(), task = await f.submit();
  const stored = await f.repo.get("v3_tasks", task.id);
  await f.repo.put("v3_tasks", task.id, {...stored, status: "processing"});
  f.advance(44000);
  await f.engine.cleanup();
  assert.equal((await f.repo.get("v3_tasks", task.id)).status, "processing");
  f.advance(17000);
  await f.engine.cleanup();
  await f.engine.cleanup();
  const failed = await f.repo.get("v3_tasks", task.id);
  assert.equal(failed.status, "failed");
  assert.equal(failed.fileID, undefined);
  const {wallet} = await f.call("account");
  assert.deepEqual([wallet.available, wallet.held, wallet.spent], [100, 0, 0]);
});

test("late worker output after recovery is discarded without charging or leaking an image", async () => {
  const f = fixture(), task = await f.submit(); let complete;
  const removed = [];
  f.provider.remove = async file => removed.push(file);
  f.provider.generate = () => new Promise(resolve => complete = resolve);
  const running = f.call("runTask", {id: task.id});
  await new Promise(setImmediate);
  f.advance(61000); await f.engine.cleanup();
  complete({imageFileID:"cloud://test/late.png",steps:[{title:"整理",action:"梳理头发"}]});
  const done = await running;
  assert.equal(done.status, "failed");
  assert.ok(removed.includes("cloud://test/late.png"));
  assert.equal((await f.call("account")).wallet.available, 100);
});

test('new tasks snapshot the selected image model instead of legacy template routing',async()=>{
 const f=fixture();
 f.provider.imageConfig={imageProvider:'dashscope',imageModel:'qwen-image-3.0-pro'};
 const template=await f.repo.get('v3_templates','hair1');
 await f.repo.put('v3_templates','hair1',{...template,imageProvider:'openrouter',imageModel:'openai/gpt-image-2.5-sunburst'});
 const task=await f.submit(),stored=await f.repo.get('v3_tasks',task.id);
 assert.equal(stored.template.imageProvider,'dashscope');assert.equal(stored.template.imageModel,'qwen-image-3.0-pro');
});
test("hard-terminated uploads have durable cleanup paths and never expose those paths to clients",async()=>{
 const f=fixture();const outputs=['cloud://test/result.png','cloud://test/result.jpg'];const removed=[];
 f.provider.outputFiles=()=>outputs;
 f.provider.remove=async file=>removed.push(file);
 f.provider.generate=()=>new Promise(()=>{});
 const task=await f.submit();f.call('runTask',{id:task.id});await new Promise(setImmediate);
 assert.equal((await f.call('getTask',{id:task.id})).outputFiles,undefined);
 assert.deepEqual((await f.repo.get('v3_tasks',task.id)).outputFiles,outputs);
 f.advance(61000);await f.engine.cleanup();
 assert.equal((await f.repo.get('v3_tasks',task.id)).status,'failed');
 assert.ok(outputs.every(file=>removed.includes(file)));
 // A remote upload may finish after this first sweep; retain a retry tombstone.
 assert.deepEqual((await f.repo.get('v3_tasks',task.id)).outputFiles,outputs);
 removed.length=0;f.advance(60000);await f.engine.cleanup();
 assert.ok(outputs.every(file=>removed.includes(file)));
 f.advance(20*60*1000);await f.engine.cleanup();
 assert.equal((await f.repo.get('v3_tasks',task.id)).outputFiles,undefined);
});
test('failed output deletion keeps retry paths until a later successful sweep',async()=>{
 const f=fixture();const outputs=['cloud://test/result.png'];
 f.provider.outputFiles=()=>outputs;f.provider.generate=()=>new Promise(()=>{});
 const task=await f.submit();f.call('runTask',{id:task.id});await new Promise(setImmediate);
 f.advance(21*60*1000);
 f.provider.remove=async file=>{if(outputs.includes(file))throw new Error('storage unavailable');};
 assert.ok((await f.engine.cleanup()).cleanupErrors>=1);
 assert.deepEqual((await f.repo.get('v3_tasks',task.id)).outputFiles,outputs);
 f.provider.remove=async()=>{};await f.engine.cleanup();
 assert.equal((await f.repo.get('v3_tasks',task.id)).outputFiles,undefined);
});
test('a failed stale-file cleanup does not block a healthy background tutorial',async()=>{
 const f=fixture(),task=await f.submit();await f.call('runTask',{id:task.id});
 await f.repo.put('v3_checks','bad-check',{id:'bad-check',expiresAt:0,fileID:'cloud://broken/input.png'});
 f.provider.remove=async file=>{if(file==='cloud://broken/input.png')throw new Error('storage unavailable');};
 const result=await f.engine.cleanup();
 assert.ok(result.cleanupErrors>=1);assert.equal((await f.call('getTask',{id:task.id})).status,'completed');
 assert.equal((await f.repo.get('v3_checks','bad-check')).cleaned,undefined);
});
test("registered invitation awards only the inviter 50 points once, including concurrent account reads", async () => {
  const f = fixture();
  await f.repo.put('v3_settings','invitation-rewards',{enabled:true,inviterPoints:50});
  const engine = createEngine({
    repo: f.repo,
    provider: f.provider,
    pricing: { diagnosis: 30, problem: 10 },
  });
  const invitation = await engine("alice", { action: "invite" });
  assert.equal(invitation.enabled, true);
  assert.equal(invitation.reward,50);
  await assert.rejects(
    engine("alice", { action: "claimInvite", code: invitation.code }),
    /自己/,
  );
  await f.repo.put("users", "bob", { status: "active", phoneVerified:true, registrationInviteCode:invitation.code });
  await Promise.all(Array.from({length:4},()=>engine("bob", { action: "account" })));
  await engine("bob", { action: "claimInvite", code: invitation.code });
  await engine("bob", { action: "claimInvite", code: invitation.code });
  assert.equal(
    (await engine("alice", { action: "account" })).wallet.available,
    150,
  );
  assert.equal(
    (await engine("bob", { action: "account" })).wallet.available,
    100,
  );
  const record=await f.repo.get('v3_invitations','bob');
  assert.equal(record.inviter,'alice');assert.equal(record.reward,50);assert.equal(record.code,invitation.code);
  const ledger=await f.repo.list('v3_ledger',{openid:'alice'});
  assert.equal(ledger.filter(row=>row.label==='邀请注册奖励').length,1);
  assert.equal(ledger.find(row=>row.label==='邀请注册奖励').invitee,'bob');
  const stats=await engine('alice',{action:'invite'});
  assert.equal(stats.acceptedCount,1);assert.equal(stats.earnedPoints,50);
});

test('existing accounts and a forged invitation cannot claim a registration referral',async()=>{
 const f=fixture();await f.repo.put('v3_settings','invitation-rewards',{enabled:true,inviterPoints:50});
 const engine=createEngine({repo:f.repo,provider:f.provider});
 const invitation=await engine('alice',{action:'invite'});
 await f.repo.put('users','old',{status:'active',phoneVerified:true});
 await assert.rejects(engine('old',{action:'claimInvite',code:invitation.code}),/注册/);
 await f.repo.put('users','new',{status:'active',phoneVerified:true,registrationInviteCode:invitation.code});
 await assert.rejects(engine('new',{action:'claimInvite',code:'f'.repeat(24)}),/一致|无效/);
 assert.equal(await f.repo.get('v3_invitations','new'),null);
 assert.equal((await engine('alice',{action:'account'})).wallet.available,100);
});

test('invitation configuration is read live and disabling it stops new rewards',async()=>{
 const f=fixture(),engine=createEngine({repo:f.repo,provider:f.provider});
 assert.equal((await engine('alice',{action:'invite'})).enabled,false);
 await f.repo.put('v3_settings','invitation-rewards',{enabled:true,inviterPoints:50});
 const invitation=await engine('alice',{action:'invite'});
 await f.repo.put('users','new',{status:'active',phoneVerified:true,registrationInviteCode:invitation.code});
 await f.repo.put('v3_settings','invitation-rewards',{enabled:false,inviterPoints:50});
 await engine('new',{action:'account'});
 assert.equal(await f.repo.get('v3_invitations','new'),null);
 assert.equal((await engine('alice',{action:'account'})).wallet.available,100);
});
test("profile changes at login preserve earlier saved preferences", async () => {
  const p = require("../cloudfunctions/beautyV3/contracts").profile({
    gender: "女",
    heightCm: 165,
    weightKg: 50,
    preferences: ["韩系", "自然"],
  });
  assert.deepEqual(p.preferences, ["韩系", "自然"]);
});

test("temporary result URL failure never deletes completed image or refunds completed work", async () => {
  const f = fixture();
  const removed = [];
  f.provider.remove = async (file) => removed.push(file);
  const task = await f.submit();
  await f.repo.put("v3_tasks", task.id, {...await f.repo.get("v3_tasks",task.id),type:"portrait"});
  f.provider.url = async () => {
    throw new Error("临时链接失败");
  };
  await assert.rejects(f.call("runTask", { id: task.id }), /临时链接/);
  const stored = await f.repo.get("v3_tasks", task.id);
  assert.equal(stored.status, "completed");
  assert.equal(stored.result.imageFileID, "cloud://test/result.jpg");
  assert.equal(removed.includes("cloud://test/result.jpg"), false);
  assert.deepEqual(
    [
      (await f.call("account")).wallet.available,
      (await f.call("account")).wallet.spent,
    ],
    [80, 20],
  );
});
test("stale queued read cannot refund a task that has just started", async () => {
  const f = fixture();
  const task = await f.submit();
  f.advance(21 * 60 * 1000);
  const original = f.repo.get;
  let intercepted = false;
  f.repo.get = async (c, id) => {
    const stale = await original(c, id);
    if (c === "v3_tasks" && id === task.id && !intercepted) {
      intercepted = true;
      await f.repo.put(c, id, {
        ...stale,
        status: "processing",
        updatedAt: 1000000 + 21 * 60 * 1000,
      });
    }
    return stale;
  };
  const current = await f.call("getTask", { id: task.id });
  assert.equal(current.status, "processing");
  assert.equal((await f.call("account")).wallet.available, 80);
});
test("background cleanup removes abandoned checked inputs after expiry", async () => {
  const f = fixture();
  const removed = [];
  f.provider.remove = async (file) => removed.push(file);
  await f.checked();
  f.advance(21 * 60 * 1000);
  await f.engine.cleanup();
  assert.deepEqual(removed, [f.photo]);
  await f.engine.cleanup();
  assert.deepEqual(removed, [f.photo]);
});

test("a new phone-verified account without a profile can check photos", async () => {
  const f = fixture();
  f.rows.delete("v3_profiles/alice");
  assert.ok((await f.checked()).id);
  assert.equal((await f.call("account")).wallet.available, 100);
});
test('an old active account cannot use protected services until phone authorization',async()=>{
 const f=fixture();await f.repo.put('users','alice',{status:'active'});
 await assert.rejects(f.call('account'),/手机号/);await assert.rejects(f.checked(),/手机号/);
 assert.equal(Number.isInteger((await f.call('settings')).pricing.diagnosis),true);
});
test('profile nickname saves to the account atomically and remains authoritative on reload',async()=>{
 const f=fixture();const u=await f.repo.get('users','alice');await f.repo.put('users','alice',{...u,nickname:'hello',phoneNumber:'13800138000'});
 assert.equal((await f.call('account')).user.nickname,'小美');assert.equal((await f.repo.get('users','alice')).nickname,'小美');
 const saved=await f.call('updateProfile',{profile:{nickname:'  新名字  ',preferences:['自然']}});
 assert.equal(saved.user.nickname,'新名字');assert.equal(saved.profile.nickname,'新名字');
 assert.equal((await f.repo.get('users','alice')).nicknameCustomized,true);
 assert.equal((await f.repo.get('users','alice')).phoneNumber,'13800138000');
 const reloaded=await f.call('account');assert.equal(reloaded.user.nickname,'新名字');assert.equal(reloaded.profile.nickname,'新名字');assert.ok(!JSON.stringify(reloaded).includes('13800138000'));
 await f.call('updateProfile',{profile:{preferences:[]}});assert.equal((await f.call('account')).user.nickname,'新名字');
 for(const nickname of ['', '  ', 'x'.repeat(25)]) await assert.rejects(f.call('updateProfile',{profile:{nickname}}),/昵称/);
 assert.equal((await f.repo.get('users','alice')).nickname,'新名字');
});
test("model-supplied geometry is never promoted to a detector measurement", async () => {
  const { createProvider } = require("../cloudfunctions/beautyV3/provider");
  const cloud = {
    downloadFile: async () => ({ fileContent: Buffer.from("synthetic") }),
    uploadFile: async ({cloudPath}) => ({fileID:"cloud://test/"+cloudPath}),
    getTempFileURL: async () => ({
      fileList: [{ tempFileURL: "https://example.com/photo.jpg" }],
    }),
  };
  const transport = async () => ({
    choices: [
      {
        message: {
          content: JSON.stringify({
            ...require('./fixtures/evidence-report').fixture(),
            geometry: {
              quality: { passed: true },
              ratios: [{ name: "脸长宽比", value: "9.99" }],
            },
          }),
        },
      },
    ],
  });
  const provider = createProvider(
    cloud,
    { DASHSCOPE_API_KEY: "test-only" },
    transport,
    {decodePhoto:async()=>({}),detect:async()=>({engine:"independent-detector"}),renderReports:async()=>["overall","features","hair","color"].map(key=>({key,bytes:Buffer.from("synthetic")}))},
  );
  const result = await provider.generate({
    type: "diagnosis",
    id:"geometry-test", openid:"alice",
    fileID: "cloud://test/beauty-inputs/alice/photo",
  });
  assert.equal(result.geometry, undefined);
});

test("narrative text cannot smuggle unmeasured numeric proportions into a report", () => {
  assert.throws(
    () =>
      validateResult("diagnosis", {
        overall: { summary: "自然" },
        features: {
          summary: "三庭比例为32:34:34",
          items: [{ title: "额头", detail: "较饱满" }],
        },
        hair: {
          summary: "平整",
          items: [{ title: "发顶", detail: "增加蓬松" }],
        },
        color: {
          summary: "冷调倾向",
          recommended: [{ name: "灰蓝", hex: "#8899aa" }],
        },
      }),
    /测量|比例/,
  );
});

test('published cloud-storage template covers and gallery get temporary URLs without exposing private configuration',async()=>{
  const f=fixture();const template=await f.repo.get('v3_templates','hair1');
  await f.repo.put('v3_templates','hair1',{...template,cover:'cloud://env/templates/cover.webp',gallery:['cloud://env/templates/main.png'],referenceFileID:'cloud://env/templates/main.png'});
  f.provider.url=async id=>'https://controlled.example/'+id.split('/').at(-1)+'?temporary=1';
  const list=await f.call('listTemplates');const detail=await f.call('getTemplate',{id:'hair1'});
  for(const item of [list.items[0],detail]){
    assert.equal(item.cover,'https://controlled.example/cover.webp?temporary=1');
    assert.deepEqual(item.gallery,['https://controlled.example/main.png?temporary=1']);
    assert.equal(item.prompt,undefined);assert.equal(item.referenceFileID,undefined);
  }
  const favorites=await f.call('favorites',{id:'hair1'});
  assert.equal(favorites.items[0].cover,detail.cover);
  await f.repo.put('v3_templates','hair1',{...template,status:'draft'});
  assert.equal((await f.call('favorites')).items.length,0);
});

test('catalog resolves cloud images as a batch without exposing private template settings',async()=>{
 const f=fixture();
 await f.repo.put('v3_templates','hair1',{id:'hair1',type:'hair',name:'发型',status:'published',cost:20,cover:'cloud://test/cover',gallery:['cloud://test/main'],referenceFileID:'cloud://test/main',prompt:'private'});
 f.provider.urls=async ids=>new Map(ids.map(id=>[id,'https://storage.example/'+id.split('/').pop()]));
 f.provider.url=async()=>{throw Error('single URL lookup must not run');};
 const result=await f.call('listTemplates');
 assert.equal(result.items[0].cover,'https://storage.example/cover');
 assert.deepEqual(result.items[0].gallery,['https://storage.example/main']);
 assert.equal(result.items[0].prompt,undefined);
 assert.equal(result.items[0].referenceFileID,undefined);
});
test('partial diagnosis deletion leaves a durable tombstone and does not break task reads',async()=>{
 const f=fixture(),removed=new Set();f.provider.generate=async t=>layeredDiagnosis(t.id);
 const task=await submitDiagnosis(f);await f.call('runTask',{id:task.id});let fail=true;
 f.provider.remove=async file=>{if(fail&&file.endsWith('-features.png'))throw new Error('storage unavailable');removed.add(file);};
 f.provider.url=async file=>{if(removed.has(file))throw new Error('missing file');return file;};
 await f.call('deleteTask',{id:task.id});assert.equal((await f.call('getTask',{id:task.id})).status,'deleted');await f.call('listTasks');
 assert.equal((await f.repo.get('v3_tasks',task.id)).outputFiles.length,4);
 fail=false;f.advance(21*60*1000);await f.engine.cleanup();
 assert.equal((await f.repo.get('v3_tasks',task.id)).outputFiles,undefined);
 assert.ok(removed.has(`cloud://env.bucket/beauty-results/alice/${task.id}-features.png`));
});


test('makeup review rejects retired bare mode before photo processing or billing', async () => {
  const f = fixture(); let inspected = 0;
  f.provider.check = async () => { inspected++; return { passed: true }; };
  await assert.rejects(f.call('checkPhoto', {
    fileID: f.photo, type: 'problem', mode: 'bare', issue: '底妆', consented: true,
  }), /仅支持妆后点评/);
  assert.equal(inspected, 0);
  assert.equal((await f.call('account')).wallet.held, 0);
  const checked = await f.call('checkPhoto', {
    fileID: f.photo, type: 'problem', mode: 'after', issue: '底妆', consented: true,
  });
  const task = await f.call('createTask', {
    checkId: checked.id, requestId: 'after-review-only', expectedCost: 10,
  });
  assert.equal(task.title, '妆后点评');
  assert.equal(task.mode, 'after');
  assert.equal(task.issue, '');
});

test('review image is exposed privately, charged once and removed with the task',async()=>{
 const f=fixture(),removed=[];f.provider.remove=async file=>removed.push(file);f.provider.url=async file=>'https://storage.example/'+encodeURIComponent(file);
 f.provider.outputFiles=t=>[`cloud://env.bucket/beauty-results/alice/${t.id}-review.png`];
 f.provider.generate=async t=>{const fileID=`cloud://env.bucket/beauty-results/alice/${t.id}-review.png`;return {summary:'妆后观察',good:[{title:'眉眼',detail:'线条清晰'}],improve:[{title:'唇缘',detail:'轻柔晕染'}],reports:[{key:'review',imageFileID:fileID}],imageFileID:fileID,reportVersion:'review-v1'};};
 const checked=await f.call('checkPhoto',{fileID:f.photo,type:'problem',mode:'after',consented:true});
 const task=await f.call('createTask',{checkId:checked.id,requestId:'review-image',expectedCost:10});
 const done=await f.call('runTask',{id:task.id});assert.equal(done.status,'completed');assert.ok(done.result.imageUrl.startsWith('https://storage.example/'));
 assert.equal(done.result.reports[0].key,'review');await f.call('runTask',{id:task.id});assert.equal((await f.call('account')).wallet.spent,10);
 await f.call('deleteTask',{id:task.id});assert.ok(removed.includes(done.result.imageFileID));assert.equal((await f.call('getTask',{id:task.id})).result,null);
});
