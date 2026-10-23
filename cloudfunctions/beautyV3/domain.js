const crypto = require("crypto");
const { createPointPayments } = require("./points-payment");
const {
  TYPES,
  text,
  ownedInput,
  profile,
  validateResult,
  validateImageResult,
  publicTemplate,
} = require("./contracts");
const CHECK_TTL = 20 * 60 * 1000,
  // A killed 45s invocation is reclaimed after a 15s termination margin.
  LEASE = 60 * 1000;
const hash = (v) =>
  crypto.createHash("sha256").update(v).digest("hex").slice(0, 40);
const resultFiles=result=>[...new Set([result?.imageFileID,...(result?.reports || []).map(r=>r.imageFileID)].filter(Boolean))];
function createEngine({
  repo,
  provider,
  clock = Date.now,
  pricing = {},
  inviteReward = 0,
  payment,
  packs = [],
  id = () => crypto.randomBytes(16).toString("hex"),
}) {
  const servicePricing = async (store) => {
    const row = await store.get("v3_settings", "service-pricing");
    const values = row ? row.pricing : pricing;
    if (row && (!values || ["diagnosis", "problem"].some(key => !Number.isSafeInteger(values[key]) || values[key] < 1 || values[key] > 100000)))
      throw new Error("服务定价配置不正确，请联系管理员");
    return { diagnosis: values?.diagnosis || null, problem: values?.problem || null };
  };
  const owned = async (store, c, tid, openid) => {
    const t = await store.get(c, text(tid, 80));
    if (!t || t.openid !== openid) throw new Error("记录不存在或无权访问");
    return t;
  };
  const nicknameFor = (u) => {
    const name=typeof u?.nickname === 'string' ? u.nickname.trim().slice(0,24) : '';
    return !name || (u?.nicknameCustomized !== true && (name === '微信用户' || name.toLowerCase() === 'hello')) ? '小美' : name;
  };
  const user = async (openid) => {
    const u = await repo.get("users", openid);
    if (!u || u.status !== "active" || u.phoneVerified !== true) throw new Error("请先通过微信手机号登录");
    return u;
  };
  const wallet = async (tx, openid) => {
    let w = await tx.get("v3_wallets", openid);
    if (!w) {
      w = { available: 100, held: 0, spent: 0, createdAt: clock() };
      await tx.put("v3_wallets", openid, w);
      await tx.put("v3_ledger", hash(openid + "register"), {
        openid,
        amount: 100,
        label: "注册赠送",
        createdAt: clock(),
      });
    }
    return w;
  };
  const invitationRules = async (store) => {
    const row = await store.get('v3_settings', 'invitation-rewards');
    const points = row ? row.inviterPoints : inviteReward;
    const enabled = (row ? row.enabled === true : true) && Number.isInteger(points) && points >= 1 && points <= 1000;
    return {enabled, inviterPoints:enabled ? points : 0};
  };
  const settleInvitation = async (tx, openid, registeredUser, rules) => {
    if (!rules.enabled || !registeredUser.registrationInviteCode) return {reward:0};
    const previous = await tx.get('v3_invitations', openid);
    if (previous) return {alreadyClaimed:true, reward:0};
    const code = registeredUser.registrationInviteCode;
    const invitation = await tx.get('v3_invite_codes', code);
    if (!invitation || invitation.openid === openid) return {reward:0};
    const inviter = await tx.get('users', invitation.openid);
    if (!inviter || inviter.status !== 'active') return {reward:0};
    const sender = await wallet(tx, invitation.openid);
    sender.available += rules.inviterPoints;
    await tx.put('v3_wallets', invitation.openid, sender);
    await tx.put('v3_invitations', openid, {
      openid, inviter:invitation.openid, code, reward:rules.inviterPoints,
      registeredAt:registeredUser.createdAt || null, createdAt:clock(),
    });
    await tx.put('v3_ledger', hash('invite:' + openid + ':' + invitation.openid), {
      openid:invitation.openid, amount:rules.inviterPoints, label:'邀请注册奖励',
      invitee:openid, inviteCode:code, createdAt:clock(),
    });
    return {reward:rules.inviterPoints};
  };
  const payments = createPointPayments({repo, payment, packs, wallet, clock});
  async function config(store, e) {
    if (!Object.hasOwn(TYPES, e.type)) throw new Error("任务类型无效");
    if (["hair", "makeup", "portrait"].includes(e.type)) {
      const t = await store.get("v3_templates", text(e.templateId, 80));
      if (!t || t.status !== "published" || t.type !== e.type)
        throw new Error("模板已下架或未发布，请重新选择");
      if (!Number.isInteger(t.cost) || t.cost < 1 || !text(t.prompt, 1600))
        throw new Error("模板配置不完整");
      return {
        type: e.type,
        templateId: t.id,
        version: t.version || 1,
        title: t.name,
        cost: t.cost,
        template: { ...t, ...(provider.imageConfigFor?provider.imageConfigFor(t):provider.imageConfig) },
      };
    }
    const cost = (await servicePricing(store))[e.type];
    if (!Number.isInteger(cost) || cost < 1)
      throw new Error("任务定价尚未配置");
    if (e.type === "problem" && e.mode !== "after")
      throw new Error("当前仅支持妆后点评，请上传妆后照片");
    return {
      type: e.type,
      title: TYPES[e.type],
      cost,
      mode: e.type === "problem" ? "after" : "",
      issue: "",
    };
  }
  const expired = (t) =>
    (t.status === "processing" && clock() - t.updatedAt > LEASE) ||
    (t.status === "image_ready" && clock() - t.tutorial.updatedAt > (t.tutorial.status === "processing" ? LEASE : CHECK_TTL)) ||
    (t.status === "queued" && clock() - t.createdAt > CHECK_TTL);
  async function finish(
    tid,
    openid,
    status,
    result,
    error,
    expiredOnly = false,
    fields = {},
  ) {
    return repo.transaction(async (tx) => {
      const t = await owned(tx, "v3_tasks", tid, openid);
      if (expiredOnly && !expired(t)) return t;
      if (!["queued", "processing", "image_ready"].includes(t.status)) return t;
      const w = await wallet(tx, openid);
      w.held -= t.cost;
      if (status === "completed") w.spent += t.cost;
      else w.available += t.cost;
      const next = {
        ...t,
        status,
        result: result || null,
        error: text(error, 180),
        updatedAt: clock(),
        revision: (t.revision || 0) + 1,
        ...fields,
      };
      delete next.fileID;
      if (status === "completed") {
        delete next.outputFiles;
        delete next.outputCleanupUntil;
      }
      await tx.put("v3_wallets", openid, w);
      await tx.put("v3_tasks", tid, next);
      await tx.put("v3_ledger", hash(tid + "finish"), {
        openid,
        taskId: tid,
        amount: status === "completed" ? 0 : t.cost,
        label:
          status === "completed"
            ? "任务完成，预占核销"
            : "任务未完成，积分返还",
        createdAt: clock(),
      });
      return next;
    });
  }
  async function recover(t) {
    if (!expired(t)) return t;
    const done = await finish(
      t.id,
      t.openid,
      "failed",
      t.status === "image_ready" ? t.result : null,
      t.status === "image_ready" ? "教程生成超时，图片已保留，积分已返还" : "任务执行超时，积分已返还，请重新提交",
      true,
      t.status === "image_ready" ? { tutorial: {status: "failed", updatedAt: clock()} } : {},
    );
    if (!["queued", "processing", "image_ready"].includes(done.status) && t.fileID)
      await provider.remove(t.fileID).catch(() => {});
    return done;
  }
  async function expose(t) {
    const safe = { ...t };
    delete safe.openid;
    delete safe.fileID;
    delete safe.template;
    delete safe.requestId;
    delete safe.outputFiles;
    delete safe.outputCleanupUntil;
    if (safe.result && resultFiles(safe.result).length) {
      const links=new Map(await Promise.all(resultFiles(safe.result).map(async file=>[file,await provider.url(file)])));
      safe.result={...safe.result,imageUrl:links.get(safe.result.imageFileID),
        ...(safe.result.reports?{reports:safe.result.reports.map(row=>({...row,imageUrl:links.get(row.imageFileID)}))}:{})};
    }
    return safe;
  }
  async function exposeTemplate(t, links) {
    const safe = publicTemplate(t);
    const resolve = source => typeof source === "string" && source.startsWith("cloud://") ? (links?.has(source) ? Promise.resolve(links.get(source)) : provider.url(source)) : Promise.resolve(source);
    safe.cover = await resolve(safe.cover);
    if (Array.isArray(safe.gallery)) safe.gallery = await Promise.all(safe.gallery.map(resolve));
    return safe;
  }
  async function runTutorial(openid, tid, execution = {}) {
    const claim = await repo.transaction(async tx => {
      const t = await owned(tx, "v3_tasks", tid, openid);
      if (t.status !== "image_ready" || t.tutorial.status !== "queued" || expired(t)) return {task:t, claimed:false};
      const next = {...t, tutorial:{status:"processing", updatedAt:clock()}, updatedAt:clock(), revision:(t.revision || 0) + 1};
      await tx.put("v3_tasks", tid, next);
      return {task:next, claimed:true};
    });
    const t = claim.task;
    if (!claim.claimed) return expose(await recover(t));
    let done;
    try {
      const tutorial = await provider.tutorial(t, execution);
      const result = validateResult(t.type, {...tutorial, imageFileID:t.result.imageFileID});
      done = await finish(t.id, openid, "completed", result, "", false, {tutorial:{status:"completed", updatedAt:clock()}});
    } catch (err) {
      done = await finish(t.id, openid, "failed", t.result, "图片已生成，教程未完成，积分已返还：" + (err.message || "请稍后查看"), false,
        {tutorial:{status:"failed", updatedAt:clock()}});
    } finally {
      await provider.remove(t.fileID).catch(() => {});
    }
    return expose(done);
  }
  const dispatch = async function (openid, e = {}, execution = {}) {
    if (e.action === "listTemplates") {
      const templates = await repo.list("v3_templates", {status:"published"});
      const files = templates.flatMap(t => [t.cover, ...(t.gallery || [])])
        .filter(source => typeof source === "string" && source.startsWith("cloud://"));
      const links = provider.urls ? await provider.urls(files) : undefined;
      return {items:await Promise.all(templates.map(t => exposeTemplate(t, links))),authoritative:true};
    }
    if (e.action === "getTemplate") {
      const t = await repo.get("v3_templates", text(e.id, 80));
      if (!t || t.status !== "published") throw new Error("模板已下架或不存在");
      return exposeTemplate(t);
    }
    if (e.action === "settings")
      return {
        pricing: await servicePricing(repo),
        ...await payments.settings(),
      };
    if (!openid) throw new Error("请先登录");
    const u = await user(openid);
    if (e.action === "reportReadiness") return provider.reportReadiness();
    if (e.action === "account")
      return repo.transaction(async (tx) => {
        const currentUser=await tx.get('users',openid);
        if(!currentUser || currentUser.status !== 'active' || currentUser.phoneVerified !== true) throw new Error('请先通过微信手机号登录');
        const ownWallet = await wallet(tx, openid);
        await settleInvitation(tx, openid, u, await invitationRules(tx));
        const nickname=nicknameFor(currentUser);
        if(currentUser.nickname !== nickname) await tx.put('users',openid,{...currentUser,nickname,updatedAt:clock()});
        return {
        user: { nickname },
        profile: {...((await tx.get("v3_profiles", openid)) || {
          gender: "",
          preferences: [],
        }),nickname},
        wallet: ownWallet,
      }; });
    if (e.action === "updateProfile") {
      const p = profile(e.profile);
      const hasNickname=Object.prototype.hasOwnProperty.call(e.profile || {},'nickname');
      if(hasNickname && (typeof e.profile.nickname !== 'string' || !e.profile.nickname.trim() || e.profile.nickname.trim().length > 24))
        throw new Error('昵称请填写1至24个字符');
      return repo.transaction(async tx=>{
        const currentUser=await tx.get('users',openid);
        if(!currentUser || currentUser.status !== 'active' || currentUser.phoneVerified !== true) throw new Error('请先通过微信手机号登录');
        const nickname=hasNickname ? e.profile.nickname.trim() : nicknameFor(currentUser);
        if(hasNickname || currentUser.nickname !== nickname)
          await tx.put('users',openid,{...currentUser,nickname,...(hasNickname?{nicknameCustomized:true}:{}),updatedAt:clock()});
        p.nickname=nickname;
        await tx.put('v3_profiles',openid,p);
        return {saved:true,profile:p,user:{nickname}};
      });
    }
    if (e.action === "checkPhoto") {
      if (!e.consented) throw new Error("请先确认照片用途");
      if (!ownedInput(e.fileID, openid))
        throw new Error("照片路径无效，请重新上传");
      const info = await config(repo, e);
      if (!provider.ready(info)) throw new Error("本次分析生成服务或模板参考图尚未配置，请稍后再试");
      let checked;
      try {
        checked = await provider.check(e.fileID, info);
      } catch (err) {
        await provider.remove(e.fileID).catch(() => {});
        throw err;
      }
      if (!checked || checked.passed !== true) {
        await provider.remove(e.fileID).catch(() => {});
        return {
          passed: false,
          message:
            text(checked && checked.message, 200) ||
            "照片不符合本次任务要求，请更换照片",
        };
      }
      const cid = hash(openid + id() + clock());
      await repo.put("v3_checks", cid, {
        openid,
        id: cid,
        fileID: e.fileID,
        ...info,
        expiresAt: clock() + CHECK_TTL,
      });
      return {
        id: cid,
        passed: true,
        message: text(checked.message, 200) || "照片可用",
        cost: info.cost,
        title: info.title,
        version: info.version || 1,
      };
    }
    if (e.action === "createTask") {
      const req = text(e.requestId, 80);
      if (!req) throw new Error("任务请求标识无效");
      const tid = hash(openid + ":" + req);
      return repo.transaction(async (tx) => {
        const previous = await tx.get("v3_tasks", tid);
        if (previous) return expose(previous);
        const c = await owned(tx, "v3_checks", e.checkId, openid);
        if (c.expiresAt < clock())
          throw new Error("照片检查已过期，请重新检查");
        if (c.used) throw new Error("照片已用于其他任务，请重新检查");
        const info = await config(tx, c);
        if (!provider.ready(info)) throw new Error("本次生成服务或模板参考图尚未配置");
        if (
          info.cost !== Number(e.expectedCost) ||
          info.version !== c.version ||
          info.cost !== c.cost
        )
          throw new Error("模板或积分价格发生变更，请重新检查并确认");
        const w = await wallet(tx, openid);
        if (w.available < info.cost)
          throw new Error("积分不足，请前往积分中心");
        const t = {
          id: tid,
          openid,
          requestId: req,
          ...info,
          fileID: c.fileID,
          status: "queued",
          revision: 0,
          createdAt: clock(),
          updatedAt: clock(),
        };
        w.available -= t.cost;
        w.held += t.cost;
        await tx.put("v3_checks", c.id, { ...c, used: tid });
        await tx.put("v3_wallets", openid, w);
        await tx.put("v3_tasks", tid, t);
        await tx.put("v3_ledger", hash(tid + "hold"), {
          openid,
          taskId: tid,
          amount: -t.cost,
          label: t.title + " · 预占",
          createdAt: clock(),
        });
        return expose(t);
      });
    }
    if (e.action === "runTask") {
      const claim = await repo.transaction(async (tx) => {
        const t = await owned(tx, "v3_tasks", e.id, openid);
        if (t.status !== "queued" || expired(t))
          return { task: t, claimed: false };
        const next = { ...t, status: "processing", updatedAt: clock(), revision:(t.revision || 0) + 1, outputCleanupUntil: clock() + CHECK_TTL,
          outputFiles: provider.outputFiles ? provider.outputFiles(t) : [] };
        await tx.put("v3_tasks", t.id, next);
        return { task: next, claimed: true };
      });
      const t = claim.task;
      if (!claim.claimed) return expose(await recover(t));
      let out, published;
      try {
        out = await provider.generate(t, {deadline: execution.deadline});
        if (["hair", "makeup"].includes(t.type)) {
          const result = validateImageResult(out);
          published = await repo.transaction(async tx => {
            const fresh = await owned(tx, "v3_tasks", t.id, openid);
            if (fresh.status !== "processing" || fresh.revision !== t.revision) return fresh;
            const next = {...fresh, status:"image_ready", result, tutorial:{status:"queued", updatedAt:clock()},
              imageReadyAt:clock(), updatedAt:clock(), revision:(fresh.revision || 0) + 1};
            delete next.outputFiles; delete next.outputCleanupUntil;
            await tx.put("v3_tasks", t.id, next);
            return next;
          });
        } else {
          const result = validateResult(t.type, out, out.geometry, t);
          published = await finish(t.id, openid, "completed", result, "", false, out.imageFileID ? {imageReadyAt:clock()} : {});
        }
        for(const file of resultFiles(out).filter(file=>!resultFiles(published.result).includes(file)))
          await provider.remove(file).catch(() => {});
        return expose(published);
      } catch (err) {
        if (out?.imageFileID) {
          // A transaction response can fail after committing. Read back before
          // any refund or deletion; persisted cleanup paths cover uncertain reads.
          const fresh = await owned(repo, "v3_tasks", t.id, openid);
          if (fresh.result?.imageFileID === out.imageFileID) {
            published = fresh;
            return expose(fresh);
          }
        }
        const failed = await finish(
            t.id,
            openid,
            "failed",
            null,
            err.message || "生成失败，积分已返还",
          );
        for(const file of resultFiles(out).filter(file=>!resultFiles(failed.result).includes(file)))
          await provider.remove(file).catch(() => {});
        published = failed;
        return expose(failed);
      } finally {
        if (published ? published.status !== "image_ready" : !out?.imageFileID)
          await provider.remove(t.fileID).catch(() => {});
      }
    }
    if (e.action === "runTutorial") return runTutorial(openid, e.id, execution);
    if (e.action === "listTasks") {
      const all = await repo.list("v3_tasks", { openid });
      const tasks = await Promise.all(
        all.sort((a, b) => b.createdAt - a.createdAt).map(recover),
      );
      return { items: await Promise.all(tasks.map(expose)) };
    }
    if (e.action === "getTask")
      return expose(await recover(await owned(repo, "v3_tasks", e.id, openid)));
    if (e.action === "cancelTask") {
      const t = await owned(repo, "v3_tasks", e.id, openid);
      if (["processing", "image_ready"].includes(t.status))
        throw new Error("任务正在执行，暂不能取消");
      const cancelled = await repo.transaction(async (tx) => {
        const fresh = await owned(tx, "v3_tasks", e.id, openid);
        if (["processing", "image_ready"].includes(fresh.status))
          throw new Error("任务正在执行，暂不能取消");
        if (fresh.status !== "queued") return fresh;
        const w = await wallet(tx, openid);
        w.held -= fresh.cost;
        w.available += fresh.cost;
        await tx.put("v3_wallets", openid, w);
        const next = { ...fresh, status: "cancelled", updatedAt: clock(), revision:(fresh.revision || 0) + 1 };
        delete next.fileID;
        await tx.put("v3_tasks", fresh.id, next);
        await tx.put("v3_ledger", hash(fresh.id + "finish"), {
          openid,
          amount: fresh.cost,
          label: "取消任务，积分返还",
          createdAt: clock(),
        });
        return next;
      });
      if (t.fileID) await provider.remove(t.fileID).catch(() => {});
      return expose(cancelled);
    }
    if (e.action === "deleteTask") {
      const t = await owned(repo, "v3_tasks", e.id, openid);
      if (["queued", "processing", "image_ready"].includes(t.status))
        throw new Error("请等待任务结束后删除");
      const files = [...new Set([...(t.outputFiles || []), ...resultFiles(t.result)])];
      // Commit the tombstone and retry paths before removing any visible object.
      await repo.transaction(async tx => {
        const fresh = await owned(tx, "v3_tasks", t.id, openid);
        if (["queued", "processing", "image_ready"].includes(fresh.status)) throw new Error("请等待任务结束后删除");
        await tx.put("v3_tasks", fresh.id, {...fresh, status:"deleted", result:null,
          revision:(fresh.revision || 0)+1, outputFiles:files, outputCleanupUntil:clock()});
      });
      await Promise.allSettled(files.map(file => provider.remove(file)));
      return { deleted: true };
    }
    if (e.action === "favorites") {
      const f = (await repo.get("v3_favorites", openid)) || { ids: [] };
      if (e.id) {
        const tid = text(e.id, 80);
        const t = await repo.get("v3_templates", tid);
        if (!t) throw new Error("模板不存在");
        await repo.transaction(async (tx) => {
          const fresh = (await tx.get("v3_favorites", openid)) || { ids: [] };
          const ids = fresh.ids.includes(tid)
            ? fresh.ids.filter((x) => x !== tid)
            : [...fresh.ids, tid];
          await tx.put("v3_favorites", openid, { ids });
        });
      }
      const latest = (await repo.get("v3_favorites", openid)) || f;
      return {
        ids: latest.ids,
        items: await Promise.all((
          await Promise.all(latest.ids.map((id) => repo.get("v3_templates", id)))
        ).filter(t => t && t.status === "published").map(t => exposeTemplate(t))),
      };
    }
    if (e.action === "feedback") {
      const message = text(e.message, 1000);
      if (!message) throw new Error("请填写反馈内容");
      await repo.put("v3_feedback", hash(openid + id() + clock()), {
        openid,
        message,
        category: text(e.category, 30),
        taskId: text(e.taskId, 80),
        status: "pending",
        createdAt: clock(),
      });
      return { saved: true };
    }
    if (e.action === "ledger")
      return {
        items: (await repo.list("v3_ledger", { openid })).sort(
          (a, b) => b.createdAt - a.createdAt,
        ),
      };
    if (e.action === "orders")
      return {
        items: (await repo.list("v3_orders", { openid })).map(payments.orderView).sort(
          (a, b) => b.createdAt - a.createdAt,
        ),
      };
    if (e.action === "invite") {
      const rules = await invitationRules(repo);
      if (!rules.enabled) return {enabled:false, message:"邀请奖励暂未开放。"};
      const code = hash("invite:" + openid).slice(0, 24);
      await repo.put("v3_invite_codes", code, {openid});
      const records = await repo.list('v3_invitations', {inviter:openid});
      return {
        enabled:true, code, reward:rules.inviterPoints,
        acceptedCount:records.length,
        earnedPoints:records.reduce((sum, row) => sum + (Number(row.reward) || 0), 0),
        message:"每邀请一位新朋友完成注册，你可获得 " + rules.inviterPoints + " 积分。新朋友仍享注册赠送100积分，每位新用户只计奖一次。",
      };
    }
    if (e.action === "claimInvite") {
      const rules = await invitationRules(repo);
      if (!rules.enabled) throw new Error("邀请奖励尚未开通");
      const code = text(e.code, 24);
      const invitation = await repo.get('v3_invite_codes', code);
      if (invitation && invitation.openid === openid) throw new Error("不能邀请自己");
      if (!u.registrationInviteCode) throw new Error("邀请奖励仅限通过邀请首次注册的新用户");
      if (code !== u.registrationInviteCode) throw new Error("邀请码与注册归属不一致");
      return repo.transaction(tx => settleInvitation(tx, openid, u, rules));
    }
    if (e.action === "purchase") return payments.purchase(openid, e);
    if (e.action === "getOrder") return payments.getOrder(openid, e.orderNo);
    if (e.action === "closeOrder") return payments.closeOrder(openid, e.orderNo);
    throw new Error("未知操作");
  };
  dispatch.reconcilePayment = payments.reconcile;
  dispatch.cleanup = async (execution = {}) => {
    const tasks = await repo.list("v3_tasks", {});
    let recovered = 0, cleanupErrors = 0, tutorials = 0;
    for (const task of tasks.filter(expired)) {
      try {
        const done = await recover(task);
        if (done.status === "failed") recovered++;
      } catch (_) { cleanupErrors++; }
    }
    // Foreground starts immediately. Service the oldest durable tutorial before
    // housekeeping so one damaged storage object cannot starve the queue.
    const pending = tasks.filter(t => t.status === "image_ready" && t.tutorial?.status === "queued" && !expired(t))
      .sort((a,b) => a.imageReadyAt - b.imageReadyAt)[0];
    if (pending && (!execution.deadline || execution.deadline - Date.now() > 1000)) {
      try { await runTutorial(pending.openid, pending.id, execution); tutorials++; }
      catch (_) { cleanupErrors++; }
    }
    for (const snapshot of tasks) {
      if (!snapshot.outputFiles?.length || (!expired(snapshot) && !["failed", "cancelled", "deleted"].includes(snapshot.status))) continue;
      try {
        const task = await repo.get("v3_tasks", snapshot.id);
        if (!task || !["failed", "cancelled", "deleted"].includes(task.status) || !task.outputFiles?.length) continue;
        await Promise.all(task.outputFiles.filter(file => !resultFiles(task.result).includes(file)).map(file => provider.remove(file)));
        // Keep retry paths for uploads that finish after the first sweep.
        if (clock() < task.outputCleanupUntil) continue;
        await repo.transaction(async tx => {
          const latest = await tx.get("v3_tasks", task.id);
          if (!latest || !["failed", "cancelled", "deleted"].includes(latest.status)) return;
          delete latest.outputFiles; delete latest.outputCleanupUntil;
          await tx.put("v3_tasks", task.id, latest);
        });
      } catch (_) { cleanupErrors++; }
    }
    const checks = await repo.list("v3_checks", {});
    let cleaned = 0;
    for (const check of checks) {
      if (check.cleaned || check.expiresAt >= clock()) continue;
      try {
        if (check.used) {
          const task = await repo.get("v3_tasks", check.used);
          if (task && ["queued", "processing", "image_ready"].includes(task.status)) continue;
        }
        await provider.remove(check.fileID);
        const next = { ...check, cleaned: true };
        delete next.fileID;
        await repo.put("v3_checks", check.id, next);
        cleaned++;
      } catch (_) { cleanupErrors++; }
    }
    return { cleaned, recovered, tutorials, cleanupErrors };
  };
  return dispatch;
}
module.exports = { createEngine };
