(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const app = $("#app");
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const paths = {
    home: "M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9",
    flower:
      "M12 12C-2 4 11-5 12 10c1-15 14-6 0 2 14-8 14 8 0 2 14 6 1 17 0 2-1 15-14 4 0-2-14 6-14-10 0-2Z",
    sparkle:
      "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5ZM20 2v4M18 4h4",
    task: "M7 4H4v17h16V4h-3M8 2h8v5H8ZM8 12h8M8 16h5",
    user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-3c0-6 16-6 16 0v3",
    camera: "M3 6h5l2-3h4l2 3h5v15H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    face: "M5 9V6a7 7 0 0 1 14 0v3M5 9v5c0 9 14 9 14 0V9M8 11h1M15 11h1M10 16h4",
    hair: "M3 18V9C3-2 21-2 21 9v9M7 10c4 0 5-6 5-6s1 6 5 6M7 10v5c0 7 10 7 10 0v-5M3 21h4M17 21h4",
    brush: "m6 15 9-12 4 3-10 12M6 15c-5 0-5 6-5 6s9 1 8-3Z",
    photo: "M3 4h18v17H3ZM3 17l5-6 5 4 3-3 5 6M15 8h.1",
    arrow: "M5 12h14m-5-5 5 5-5 5",
    back: "m14 5-7 7 7 7",
    heart: "M12 21 3 12C-3 4 8-2 12 7c4-9 15-3 9 5Z",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6",
    coin: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v12M9 9h5M9 15h5",
    check: "m5 12 4 4L19 6",
    chevron: "m9 5 7 7-7 7",
    warning: "m12 3 10 18H2ZM12 9v5M12 17h.1",
    close: "m5 5 14 14M19 5 5 19",
    gift: "M3 9h18v4H3ZM5 13v8h14v-8M12 9v12M12 9C-1 9 7-3 12 9c5-12 13 0 0 0Z",
    feedback: "M3 4h18v13H9l-6 4ZM7 9h10M7 13h6",
    download: "M12 3v12m-5-5 5 5 5-5M3 17v4h18v-4",
    edit: "m4 16 12-13 5 5L8 21H3Z",
    order: "M5 2h14v20l-3-2-4 2-4-2-3 2ZM8 7h8M8 12h8M8 17h5",
    share:
      "M18 5 7 11M7 13l11 6M21 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 20a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  };
  const icon = (name) =>
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.sparkle}"/></svg>`;
  const assets = {
    avatar: "./assets/avatar.svg",
    source: "./assets/profile.png",
    editorial: "./assets/editorial.jpg",
    fresh: "./assets/fresh.jpg",
  };
  const templates = [
    {
      id: "m1",
      kind: "makeup",
      title: "清透杏桃妆",
      sub: "日常 · 新手友好",
      cost: 18,
      img: assets.fresh,
      tags: ["通勤", "自然气色", "约15分钟"],
      desc: "柔和杏桃色点亮眉眼与双颊，让日常妆感轻盈、有气色。",
      requires: "清晰正脸，素颜或淡妆，五官无遮挡",
      scope: "仅改变妆容，保留本人五官、发型与背景",
    },
    {
      id: "h1",
      kind: "hair",
      title: "轻盈法式盘发",
      sub: "发型 · 约会与宴会",
      cost: 22,
      img: assets.editorial,
      tags: ["蓬松颅顶", "轻盈碎发", "约10分钟"],
      desc: "松弛的发顶轮廓搭配自然碎发，找到恰到好处的轻盈感。",
      requires: "完整头顶和两侧头发可见，无帽子遮挡",
      scope: "改变所选发型，保留五官、妆容与服装",
    },
    {
      id: "m2",
      kind: "makeup",
      title: "玫瑰微醺妆",
      sub: "妆容 · 晚宴",
      cost: 28,
      img: assets.editorial,
      tags: ["玫瑰色系", "细腻光泽", "约25分钟"],
      desc: "低饱和玫瑰色与柔光底妆，为晚间场景添一点温柔的仪式感。",
      requires: "清晰正脸，素颜或淡妆，五官无遮挡",
      scope: "仅改变妆容，不改变面部结构",
    },
    {
      id: "h2",
      kind: "hair",
      title: "自然空气刘海",
      sub: "发型 · 日常",
      cost: 20,
      img: assets.fresh,
      tags: ["轻薄刘海", "自然层次", "日常打理"],
      desc: "轻薄刘海搭配自然发尾，减少厚重感，保留发型的呼吸感。",
      requires: "完整头顶、额头及发尾可见",
      scope: "改变刘海与发型轮廓，其他区域保持",
    },
    {
      id: "p1",
      kind: "photo",
      title: "法式新娘肖像",
      sub: "写真 · 婚纱",
      cost: 40,
      img: assets.editorial,
      tags: ["婚纱", "柔光", "单人肖像"],
      desc: "以柔光、珍珠与简洁构图，记录自己的浪漫时刻。",
      requires: "本人单人照片，面部清晰，可补充整体照片",
      scope: "可改变服装、妆发、场景与构图，保留本人辨识度",
    },
    {
      id: "p2",
      kind: "photo",
      title: "花间古装",
      sub: "写真 · 古装",
      cost: 40,
      art: "ancient",
      tags: ["古装", "花间", "柔和色调"],
      desc: "花影与古典衣饰构成的个人写真，呈现清雅的东方意境。",
      requires: "本人单人照片，面部清晰",
      scope: "按参考风格改变造型与背景，保留本人辨识度",
    },
    {
      id: "p3",
      kind: "photo",
      title: "山间侠影",
      sub: "写真 · 武侠",
      cost: 40,
      art: "wuxia",
      tags: ["武侠", "山间", "电影氛围"],
      desc: "山雾、衣袂与利落构图，尝试属于自己的武侠意境。",
      requires: "本人单人照片，面部清晰",
      scope: "按参考风格改变造型、场景与姿势",
    },
    {
      id: "p4",
      kind: "photo",
      title: "简洁证件照",
      sub: "写真 · 证件照",
      cost: 20,
      img: assets.source,
      tags: ["证件照", "白底", "正面构图"],
      desc: "规整的正面构图与白色背景，保留清晰真实的面部特征。",
      requires: "清晰正脸，五官无遮挡，表情自然",
      scope: "调整背景与构图，不做夸张改脸；规格以所选用途为准",
    },
  ];
  const kindNames = {
    diagnosis: "面部分析",
    hair: "换个发型",
    makeup: "试试妆容",
    photo: "生成写真",
    problem: "问题分析",
  };
  const kindIcons = {
    diagnosis: "face",
    hair: "hair",
    makeup: "brush",
    photo: "photo",
    problem: "sparkle",
  };
  const KEY = "xiaomei-prototype-v3-21";
  const seed = () => ({
    balance: 100,
    favorites: ["m1"],
    profile: {
      name: "小美",
      height: "",
      weight: "",
      gender: "女性",
      preference: "自然清透",
    },
    orders: [],
    ledger: [{ title: "首次注册赠送", amount: 100, note: "演示积分" }],
    feedback: [],
    tasks: [
      {
        id: "sample-d",
        kind: "diagnosis",
        title: "我的面部分析",
        status: "done",
        cost: 30,
        seed: true,
        createdAt: 0,
      },
      {
        id: "sample-m",
        kind: "makeup",
        title: "清透杏桃妆",
        templateId: "m1",
        status: "done",
        cost: 18,
        seed: true,
        createdAt: 0,
      },
      {
        id: "sample-p",
        kind: "photo",
        title: "法式新娘肖像",
        templateId: "p1",
        status: "failed",
        cost: 40,
        seed: true,
        createdAt: 0,
      },
    ],
  });
  let state;
  try {
    state = JSON.parse(localStorage.getItem(KEY)) || seed();
  } catch {
    state = seed();
  }
  for (const task of state.tasks) {
    if (task.kind === "diagnosis" && task.title === "我的面部整体诊断") {
      task.title = "我的面部分析";
    }
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  };
  let route = { name: "home" },
    stack = [],
    photo = null,
    draft = null,
    filter = "all",
    search = "",
    favoriteOnly = false,
    taskFilter = "all",
    taskKind = "all",
    packIndex = 1,
    reportTab = "overview",
    resultTab = "effect",
    feedbackTask = null;
  let timers = new Map(),
    toastTimer;
  const getTemplate = (id) => templates.find((t) => t.id === id);
  const tplFor = (kind) => templates.find((t) => t.kind === kind);
  function toast(message) {
    $("#toast").textContent = message;
    $("#toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 3400);
  }
  function go(name, data = {}) {
    stack.push(route);
    route = { name, ...data };
    render();
    app.scrollTop = 0;
  }
  function nav(name) {
    route = { name };
    stack = [];
    render();
    app.scrollTop = 0;
  }
  function back() {
    route = stack.pop() || { name: "home" };
    render();
    app.scrollTop = 0;
  }
  function header(title, sub = "") {
    return `<header class="back-head"><button class="round" data-action="back" aria-label="返回">${icon("back")}</button><div><h2>${esc(title)}</h2>${sub ? `<small>${esc(sub)}</small>` : ""}</div></header>`;
  }
  function steps(active) {
    return `<div class="stepper" aria-label="任务流程：选择、上传、确认、执行、结果">${[0, 1, 2, 3, 4].map((n) => `<span class="${n <= active ? "active" : ""}"></span>`).join("")}</div>`;
  }
  function favorite(t) {
    const saved = state.favorites.includes(t.id);
    return `<button class="favorite ${saved ? "saved" : ""}" data-action="favorite" data-id="${t.id}" aria-label="${saved ? "取消收藏" : "收藏"}${esc(t.title)}" aria-pressed="${saved}">${icon("heart")}</button>`;
  }
  function templateVisual(t) {
    return t.img
      ? `<img src="${t.img}" alt="${esc(t.title)}参考素材">`
      : `<div class="art-cover ${t.art}"><span>${t.art === "ancient" ? "花间" : "侠影"}</span>${icon("flower")}<small>风格示意</small></div>`;
  }
  function card(t) {
    return `<article class="template-card">${favorite(t)}<button class="template-open" data-action="template" data-id="${t.id}"><div class="template-image">${templateVisual(t)}<span class="image-label">${esc(t.kind === "hair" ? "发型" : t.kind === "makeup" ? "妆容" : t.sub.split(" · ")[1])}</span></div><div class="template-copy"><small>${esc(t.sub)}</small><h4>${esc(t.title)}</h4><div class="price-row"><b>${t.cost} 积分</b><span>${t.kind === "photo" ? "1张效果" : "效果＋步骤"}</span></div></div></button></article>`;
  }
  function sectionTitle(title, action, label = "查看全部") {
    return `<div class="section-title"><h3>${title}</h3>${action ? `<button ${action}>${label} →</button>` : ""}</div>`;
  }
  function homeHero() {
    return `<section class="hero portrait-hero" aria-label="模特面部分析示意"><img class="hero-model" src="${assets.editorial}" alt="模特面部与妆发分析示意"><div class="portrait-shade"></div><span class="portrait-caption">面部分析 · 示意</span><svg class="portrait-lines" viewBox="0 0 360 264" aria-hidden="true"><path d="M112 75h35l21 18M246 126h-25l-18 12M121 158h27l21-13"/><circle cx="168" cy="93" r="3"/><circle cx="203" cy="138" r="3"/><circle cx="169" cy="145" r="3"/></svg><span class="analysis-tag tag-hair">${icon("hair")}发型适配</span><span class="analysis-tag tag-color">${icon("sparkle")}个人色彩</span><span class="analysis-tag tag-features">${icon("face")}五官比例</span>${photo ? `<div class="picked hero-picked"><img src="${photo.url}" alt="已选照片"><span>已选照片</span><button class="text-button" data-action="pick-home">更换</button></div>` : ""}<div class="hero-actions"><button class="primary" data-action="${photo ? "choose" : "pick-home"}">${icon(photo ? "sparkle" : "camera")}${photo ? "选择要做的任务" : "上传我的照片"}</button>${!photo ? '<button class="text-button" data-action="example-home">用示例照片体验 →</button>' : ""}</div></section>`;
  }
  function home() {
    const active = state.tasks.find((t) =>
      ["queued", "processing"].includes(t.status),
    );
    return `<header class="app-header"><div class="user-mini"><img src="${assets.avatar}" alt="卡通头像"><div><small>你好，${esc(state.profile.name)}</small><strong>今天，发现新的自己</strong></div></div><button class="points" data-action="panel" data-id="points">${icon("coin")}${state.balance} 积分</button></header><div class="content">${homeHero()}${sectionTitle("先了解自己")}<div class="diagnose-grid"><button class="diagnose-card" data-start="diagnosis">${icon("face")}<span class="arrow">↗</span><strong>面部分析</strong><small>总体 · 五官 · 发型 · 个人色彩</small></button><button class="diagnose-card soft" data-start="problem">${icon("sparkle")}<span class="arrow">↗</span><strong>妆造问题</strong><small>妆后点评 · 黑眼圈 · 底妆</small></button></div>${sectionTitle("再尝试喜欢的风格")}<div class="quick-grid">${[
      ["hair", "hair", "换个发型", "看效果 · 学打理"],
      ["makeup", "brush", "试试妆容", "看妆效 · 跟着画"],
      ["photo", "photo", "拍张写真", "婚纱 · 古装 · 武侠"],
    ]
      .map(
        ([k, i, n, s]) =>
          `<button class="quick-card" data-category="${k}">${icon(i)}<strong>${n}</strong><small>${s}</small></button>`,
      )
      .join(
        "",
      )}</div>${active ? `${sectionTitle("继续上次任务")}<button class="task-card" data-action="task" data-id="${active.id}"><div class="task-thumb">${icon(kindIcons[active.kind])}</div><div><span class="badge working">${active.status === "queued" ? "排队中" : "处理中"}</span><h3>${esc(active.title)}</h3><small>去任务中心查看进度 →</small></div></button>` : ""}${sectionTitle("为你精选", 'data-category="all"')}<div class="template-grid">${card(templates[0])}${card(templates[1])}</div><p class="fine-print">暂面向女性用户。你的照片只用于所选任务，管理入口在“我的”。</p></div>`;
  }
  function inspiration() {
    const filtered = templates.filter(
      (t) =>
        (filter === "all" || t.kind === filter) &&
        (!favoriteOnly || state.favorites.includes(t.id)) &&
        `${t.title}${t.sub}${t.tags.join("")}`.includes(search),
    );
    return `<header class="page-head"><div><h2>灵感</h2><p>找到一种风格，看看自己的样子</p></div><button class="round" data-action="favorites" aria-label="我的收藏">${icon("heart")}</button></header><div class="content"><label class="search">${icon("search")}<input id="search" placeholder="搜索风格、场景或模板" value="${esc(search)}" aria-label="搜索模板"></label><div class="chips">${[
      ["all", "推荐"],
      ["hair", "发型"],
      ["makeup", "妆容"],
      ["photo", "写真"],
    ]
      .map(
        ([v, n]) =>
          `<button class="${filter === v ? "active" : ""}" data-category="${v}">${n}</button>`,
      )
      .join(
        "",
      )}</div><div class="collection-banner"><div><h3>${favoriteOnly ? "我的灵感收藏" : "一份灵感，一次新的尝试"}</h3><p>${favoriteOnly ? "喜欢的风格，随时回来看看" : "效果预览与步骤说明 · 使用前明示积分"}</p></div>${icon("flower")}</div><div class="chips chip-small"><button class="${!favoriteOnly ? "active" : ""}" data-action="toggle-favorites" data-id="all">全部模板</button><button class="${favoriteOnly ? "active" : ""}" data-action="toggle-favorites" data-id="saved">只看收藏</button></div><div class="template-grid" id="template-grid">${filtered.map(card).join("")}</div><p id="search-empty" class="empty" ${filtered.length ? "hidden" : ""}>没有找到匹配的模板，换个关键词试试。</p><p class="fine-print">原型示例模板与积分价格，正式内容由灵感库后台生成、验证与发布。</p></div>`;
  }
  function detail() {
    const t = getTemplate(route.id);
    return `${header("模板详情", t.sub)}<div class="content"><div class="detail-cover">${templateVisual(t)}${favorite(t)}<span class="cover-caption">参考素材 · 原型示意</span></div><div class="detail-title"><h2>${t.title}</h2><span>${t.cost} 积分</span></div><p class="paragraph">${t.desc}</p><div class="tags">${t.tags.map((x) => `<span>${x}</span>`).join("")}</div><div class="box"><h3>这次你会得到</h3><div class="row"><span>效果图</span><b>1张 · 单人</b></div><div class="row"><span>${t.kind === "photo" ? "内容" : "操作步骤"}</span><b>${t.kind === "hair" ? "简单打理与造型步骤" : t.kind === "makeup" ? "个性化化妆步骤" : "对应风格写真"}</b></div></div><div class="box"><h3>照片要求</h3><p class="paragraph">${t.requires}</p></div><div class="box"><h3>改变范围</h3><p class="paragraph">${t.scope}</p></div></div><div class="bottom-action"><button class="primary" data-action="use-template" data-id="${t.id}">使用这个模板 · ${t.cost} 积分 ${icon("arrow")}</button></div>`;
  }
  const requirement = (kind) =>
    ({
      diagnosis: [
        "正脸清晰，五官与完整头发可见",
        "色彩分析使用自然光，避免浓妆与滤镜",
        "整体照片可以使用，面部太小时需要补图",
      ],
      hair: ["完整头顶、额头与两侧头发可见", "不要戴帽子，保留发尾与头部空间"],
      makeup: ["使用本人素颜或淡妆照片", "五官清晰，避免瘦脸、大眼等美颜"],
      photo: ["本人单人照片，面部清晰", "可使用整体照片，不上传多人合照"],
      problem:
        draft?.mode === "review"
          ? ["上传当前妆后照片，眼唇细节可见", "生成的妆后效果图也可作视觉点评"]
          : ["上传素颜照片，相关部位清晰", "选择黑眼圈或底妆问题"],
    })[kind];
  function upload() {
    const t = getTemplate(draft.templateId);
    return `${header(draft.kind === "problem" ? "问题分析" : kindNames[draft.kind], "选择照片 → 检查 → 确认积分")}<div class="content">${steps(1)}<h2 class="flow-title">${draft.kind === "problem" ? "先告诉我，你想改善什么。" : "用自己的照片，开始尝试。"}</h2><p class="flow-subtitle">${t ? `当前模板：${t.title}` : draft.kind === "diagnosis" ? "一份报告，了解总体、五官、发型与个人色彩。" : "按照片实际情况选择诊断方式。"}</p>${draft.kind === "problem" ? `<div class="mode-grid"><button data-action="mode" data-id="review" class="${draft.mode === "review" ? "active" : ""}"><strong>妆后点评</strong><small>哪里画得好，哪里可调整</small></button><button data-action="mode" data-id="bare" class="${draft.mode === "bare" ? "active" : ""}"><strong>素颜问题建议</strong><small>针对一个问题给出方案</small></button></div>${draft.mode === "bare" ? `<div class="chips"><button data-action="problem" data-id="黑眼圈" class="${draft.problem === "黑眼圈" ? "active" : ""}">黑眼圈修饰</button><button data-action="problem" data-id="底妆" class="${draft.problem === "底妆" ? "active" : ""}">底妆方案</button></div>` : ""}` : ""}<div class="upload-box">${photo ? `<img src="${photo.url}" alt="本次已选照片"><button class="replace" data-action="pick">${icon("camera")}更换照片</button>` : `<button data-action="pick">${icon("camera")}<strong>选择我的照片</strong><small>从相册选择面部或整体照片</small></button>`}</div><button class="secondary" data-action="example">使用示例照片体验流程</button>${photo ? `<div class="check-note ${$("#demo-bad-photo").checked ? "warn" : ""}">${icon($("#demo-bad-photo").checked ? "warning" : "check")}${$("#demo-bad-photo").checked ? "演示检查：面部被遮挡，请更换照片" : photo.example ? "示例照片 · 演示检查通过" : "已读取照片 · 正式版将进行照片质量检查"}</div>` : ""}<div class="box"><h3>拍摄小提示</h3><ul class="list">${requirement(
      draft.kind,
    )
      .map((s) => `<li>${s}</li>`)
      .join(
        "",
      )}</ul></div><label class="consent"><input id="photo-consent" type="checkbox" ${draft.consent ? "checked" : ""}>我确认这是本人或有权使用的照片，并了解仅用于本次任务。</label><p class="fine-print">原型不上传照片、不做真实分析。可用示例照片走完整条路径。</p></div><div class="bottom-action"><button class="primary" data-action="confirm" ${!photo || !draft.consent ? "disabled" : ""}>下一步 · 确认任务 ${icon("arrow")}</button></div>`;
  }
  function confirmPage() {
    const t = getTemplate(draft.templateId),
      cost = draftCost(),
      title = draftTitle();
    return `${header("确认任务", "提交前，看看本次会得到什么")}<div class="content">${steps(2)}<h2 class="flow-title">准备好了，就开始吧。</h2><div class="box summary-photo"><img src="${photo.url}" alt="本次照片"><div><h3>${esc(title)}</h3><small>${kindNames[draft.kind]} · ${photo.example ? "示例照片" : "本人照片"}</small></div></div><div class="box"><h3>本次交付</h3>${draft.kind === "diagnosis" ? ["总体印象与五官分析", "刘海、发顶发尾与蓬松度建议", "韩式个人色彩倾向与参考色板"].map((x) => `<div class="row"><span>${x}</span><b>${icon("check")}</b></div>`).join("") : `<div class="row"><span>输出内容</span><b>${draft.kind === "problem" ? "针对性建议报告" : "1张效果图"}</b></div>${["hair", "makeup"].includes(draft.kind) ? `<div class="row"><span>附带步骤</span><b>${draft.kind === "hair" ? "简单做发型步骤" : "化妆步骤"}</b></div>` : ""}`}<div class="row"><span>处理方式</span><b>任务中心可随时查看</b></div></div><div class="box cost-box"><div><h3>本次消耗</h3><small>原型示例定价</small></div><div><span class="big-price">${cost}</span> <small>积分</small></div></div><p class="balance-note">可用 ${state.balance} 积分 · 提交后剩余 ${Math.max(0, state.balance - cost)} 积分</p>${state.balance < cost ? `<div class="check-note warn">${icon("warning")}积分不足，请先到积分中心补充。</div><button class="text-button" data-action="panel" data-id="points">前往积分中心 →</button>` : ""}<div class="box"><h3>积分与结果说明</h3><p class="paragraph">提交时预占积分，完整交付后核销。系统失败返还本次积分，不重复收费。示例报告与图像用于展示结果页结构。</p></div></div><div class="bottom-action"><button class="primary" data-action="submit" ${state.balance < cost ? "disabled" : ""}>确认并开始 · ${cost} 积分 ${icon("sparkle")}</button></div>`;
  }
  function draftCost() {
    return (
      getTemplate(draft?.templateId)?.cost ||
      (draft?.kind === "diagnosis" ? 30 : 12)
    );
  }
  function draftTitle() {
    return (
      getTemplate(draft?.templateId)?.title ||
      (draft?.kind === "diagnosis"
        ? "我的面部分析"
        : draft?.mode === "review"
          ? "我的妆后点评"
          : `${draft?.problem || "黑眼圈"}妆造建议`)
    );
  }
  function taskCard(t) {
    const tpl = getTemplate(t.templateId),
      status = {
        queued: "排队中",
        processing: "处理中",
        done: "已完成",
        failed: "失败 · 已返还",
        cancelled: "已取消 · 已返还",
      }[t.status];
    return `<button class="task-card" data-action="task" data-id="${t.id}">${tpl?.img ? `<img src="${tpl.img}" alt="任务参考素材">` : `<div class="task-thumb">${icon(kindIcons[t.kind])}</div>`}<div><span class="badge ${["queued", "processing"].includes(t.status) ? "working" : ["failed", "cancelled"].includes(t.status) ? "failed" : ""}">${status}</span><h3>${esc(t.title)}</h3><div class="task-meta"><span>${kindNames[t.kind]}${t.seed ? " · 示例记录" : ""}</span><span>${t.cost} 积分</span></div></div></button>`;
  }
  function tasks() {
    const list = state.tasks.filter(
      (t) =>
        (taskFilter === "all" ||
          (taskFilter === "active" &&
            ["queued", "processing"].includes(t.status)) ||
          (taskFilter === "done" && t.status === "done") ||
          (taskFilter === "failed" &&
            ["failed", "cancelled"].includes(t.status))) &&
        (taskKind === "all" || t.kind === taskKind),
    );
    return `<header class="page-head"><div><h2>任务</h2><p>每一次尝试，都在这里留下结果</p></div>${icon("task")}</header><div class="content"><div class="chips">${[
      ["all", "全部"],
      ["active", "进行中"],
      ["done", "已完成"],
      ["failed", "失败 / 取消"],
    ]
      .map(
        ([v, n]) =>
          `<button class="${taskFilter === v ? "active" : ""}" data-action="task-filter" data-id="${v}">${n}</button>`,
      )
      .join(
        "",
      )}</div><label class="form-field">任务类型<select id="task-kind"><option value="all">所有类型</option>${Object.entries(
      kindNames,
    )
      .map(
        ([v, n]) =>
          `<option value="${v}" ${taskKind === v ? "selected" : ""}>${n}</option>`,
      )
      .join(
        "",
      )}</select></label>${list.length ? list.map(taskCard).join("") : `<div class="empty">${icon("task")}<p>这里还没有对应任务。</p><button class="text-button" data-nav="home">去首页开始一次尝试 →</button></div>`}<p class="fine-print">示例记录用于展示历史状态，不计入当前演示余额。新任务可在此看到进度、结果与积分返还。</p></div>`;
  }
  function taskDetail() {
    const t = state.tasks.find((x) => x.id === route.id);
    if (!t)
      return header("任务详情") + '<div class="empty">该任务已删除。</div>';
    if (t.status === "done") return result(t);
    const failed = ["failed", "cancelled"].includes(t.status),
      stages =
        t.kind === "diagnosis"
          ? [
              "照片与任务检查",
              "总体与五官分析",
              "发型与色彩分析",
              "整理报告与质量检查",
            ]
          : t.kind === "problem"
            ? [
                "照片与任务检查",
                "检查相关部位",
                "整理针对性建议",
                "报告质量检查",
              ]
            : [
                "照片与任务检查",
                "生成效果图",
                t.kind === "photo" ? "检查人物与风格" : "整理操作步骤",
                "图文与质量检查",
              ];
    return `${header("任务详情", kindNames[t.kind])}<div class="content">${steps(3)}<section class="processing-hero"><div class="orbit ${failed ? "static" : ""}">${icon(failed ? "warning" : kindIcons[t.kind])}</div><h2>${failed ? (t.status === "cancelled" ? "任务已取消" : "这次没有完成") : t.status === "queued" ? "你的任务已排队" : "正在准备你的结果"}</h2><p>${failed ? `${t.cost}积分已返还，不重复收费。` : "可以先离开，任务中心会保留进度。"}</p></section><div class="box"><h3>${esc(t.title)}</h3>${failed ? `<p class="paragraph">${t.seed ? "示例：模型未能生成合格图片。" : "原型模拟：服务未能完成本次任务。"}请检查照片后再发起关联任务。</p>` : stages.map((s, i) => `<div class="timeline ${i < (t.stage || 0) ? "done" : i === (t.stage || 0) ? "current" : ""}">${icon(i < (t.stage || 0) ? "check" : i === (t.stage || 0) ? "sparkle" : "task")}<div><strong>${s}</strong>${i === (t.stage || 0) ? "<small> · 演示执行中</small>" : ""}</div></div>`).join("")}</div><div class="box"><div class="row"><span>任务积分</span><b>${t.cost} 积分 · ${failed ? "已返还" : "已预占"}</b></div><div class="row"><span>结果位置</span><b>任务中心</b></div></div>${failed ? `<button class="primary" data-action="retry" data-id="${t.id}">检查照片后重试</button>` : `<button class="primary" data-nav="tasks">返回任务中心</button>${t.status === "queued" ? `<button class="text-button" data-action="cancel" data-id="${t.id}">取消排队并返还积分</button>` : ""}`}<p class="fine-print">处理阶段为原型模拟，不代表模型真实进度。</p></div>`;
  }
  const tutorial = (kind, templateId) =>
    templateId === "h2"
      ? [
          [
            "确认刘海长度",
            "先检查现有刘海长度；需要剪短或改变层次时，交由专业人员处理，不把剪发当作日常打理。",
          ],
          [
            "整理分区",
            "梳顺刘海，取出少量前额头发，避免把两侧厚重发量一起压向额头。",
          ],
          [
            "轻吹发根",
            "从发根轻吹，交替调整方向，让发根自然站起，避免高温久吹。",
          ],
          [
            "整理自然弧度",
            "用圆梳轻带发尾，少量调整刘海弧度，保留间隙与透气感。",
          ],
          [
            "检查并定型",
            "自然拨开刘海，检查两侧与发尾衔接；仅少量定型，不向后盘起头发。",
          ],
        ]
      : templateId === "m2"
        ? [
            [
              "柔光底妆",
              "薄铺贴近肤色的底妆，局部遮瑕，保留皮肤质感与柔光，不叠加过量珠光。",
            ],
            ["柔和眉形", "沿自身眉形补齐，眉头轻、眉尾清晰，避免粗重边缘。"],
            [
              "玫瑰眉眼",
              "低饱和玫瑰棕轻铺眼窝，深玫瑰棕少量压在睫毛根部；细眼线自然收尾。",
            ],
            [
              "微醺玫瑰腮红",
              "少量柔和玫瑰色在颊部晕开，与眼影协调，边缘保持柔和。",
            ],
            [
              "光泽与玫瑰唇妆",
              "少量高光点亮，唇妆选择同色系玫瑰棕，薄涂后局部加强光泽。",
            ],
            [
              "整体检查",
              "在自然光下检查玫瑰色系是否协调，适度定妆，避免眼颊同时过重。",
            ],
          ]
        : kind === "hair"
          ? [
              [
                "准备头发与工具",
                "梳顺头发，准备发圈、发夹与少量定型产品。发长不够时只能预览，实际造型需调整。",
              ],
              [
                "整理发顶蓬松度",
                "从发根轻轻提起发顶，小范围吹松，避免将整片头发拉得过紧。",
              ],
              [
                "分区并固定",
                "将两侧头发向后收拢，在后部松松固定，保留发顶自然轮廓。",
              ],
              [
                "整理刘海与发尾",
                "少量留出脸侧碎发，调整刘海走向；按模板整理发尾或盘发形状。",
              ],
              [
                "检查与轻量定型",
                "正侧面检查轮廓，少量定型。需剪发或烫染的部分交给专业人员处理。",
              ],
            ]
          : [
              [
                "轻薄底妆",
                "选择贴近肤色的底妆，从面中薄铺向外，局部少量遮瑕，避免一层过厚。",
              ],
              [
                "自然眉形",
                "沿自身眉形补齐稀疏区域，眉头轻、眉尾清晰，保留自然结构。",
              ],
              [
                "杏桃眉眼",
                "浅杏色铺眼窝，深一档颜色少量压在睫毛根部；细眼线沿自身眼形收尾。",
              ],
              [
                "轻盈腮红",
                "少量杏桃色落在颊部，再向外轻扫。先薄后叠，避免一次画出明显色块。",
              ],
              [
                "光影与唇妆",
                "少量高光提亮，按自身轮廓自然修容；唇色与腮红同一色系，轻薄涂匀。",
              ],
              [
                "整体检查",
                "在自然光下检查色差与边缘，适度定妆，确认眼线、腮红和唇色协调。",
              ],
            ];
  function tutorialHtml(kind, templateId) {
    return tutorial(kind, templateId)
      .map(
        ([title, text], i) =>
          `<div class="tutorial-step"><span>${i + 1}</span><div><h4>${title}</h4><p>${text}</p></div></div>`,
      )
      .join("");
  }
  function diagnosticBody() {
    const sections = {
      overview: `<div class="report-intro"><h3>柔和线条，清晰重心。</h3><p>示例报告：轮廓偏柔和，眉眼视觉集中。轻盈发顶和自然配色可以保留这份协调感。</p></div><section class="report-section"><h3>五官分析</h3><p>脸型与协调性：示例为偏椭圆轮廓。额头线条平顺，颧部过渡柔和，下颌收拢自然。</p><div class="metrics"><div class="metric"><strong>1.42</strong><small>面部长宽比 · 示例数值</small></div><div class="metric"><strong>待确认</strong><small>三庭 · 发际线需补充清晰照片</small></div></div></section><section class="report-section"><h3>发型分析</h3><p>刘海可保留轻薄感，发顶适当提起，发尾减少厚重堆积。建议尝试轻盈法式盘发或空气刘海。</p></section><section class="report-section"><h3>韩式个人色彩</h3><p>示例倾向：暖柔色系。推荐杏桃、奶油、柔和棕色；照片光线会影响判断，属于参考方向。</p>${colorSwatches()}</section>`,
      features: `<section class="report-section"><h3>五官与轮廓特点</h3><p>示例：椭圆轮廓、面部重心集中。额头、颧骨和下颌过渡较柔和，适合自然眉形与轻量光影。</p><div class="metrics"><div class="metric"><strong>1.42</strong><small>长宽比 · 示例计算值</small></div><div class="metric"><strong>无法可靠测量</strong><small>三庭：需露出发际线补拍</small></div></div></section><div class="box"><h3>让五官更协调</h3><p class="paragraph">眉头不过度加深，保持自然眼形。修容少量叠加，不改变面部结构；比例本身不代表美丑。</p></div>`,
      hair: `<section class="report-section"><h3>从发顶到发尾</h3>${[
        ["刘海方向", "轻薄、自然分开，避免厚重覆盖眉眼。"],
        ["发顶蓬松度", "在发根适度提起，保持自然的头部轮廓。"],
        ["发尾轮廓", "减少重心过低的堆积，保留轻盈层次。"],
      ]
        .map(
          ([n, t]) =>
            `<div class="box"><h3>${n}</h3><p class="paragraph">${t}</p></div>`,
        )
        .join("")}</section>`,
      color: `<div class="report-intro"><h3>暖柔色系 · 示例倾向</h3><p>建议使用柔和暖调。此处展示韩式个人色彩报告结构，不是对上传照片的真实分类。</p></div>${colorSwatches()}<div class="box"><h3>妆容 · 发色 · 服装颜色</h3><ul class="list"><li>妆容：杏桃、柔和玫瑰棕。</li><li>发色：自然棕、柔和暖棕。</li><li>服装：奶油、米杏、鼠尾草绿。</li><li>谨慎尝试：强冷光、荧光高饱和配色。</li></ul></div><p class="fine-print">正式分析需自然或中性光照片；无法确定细分类型时给出候选倾向与补拍建议。</p>`,
    };
    return sections[reportTab];
  }
  function colorSwatches() {
    return `<div class="swatches">${[
      ["#cd9c8d", "杏桃"],
      ["#c3b094", "米杏"],
      ["#ab937e", "柔棕"],
      ["#929c88", "灰绿"],
      ["#b57f82", "玫瑰"],
    ]
      .map(
        ([c, n]) => `<span class="swatch" style="background:${c}">${n}</span>`,
      )
      .join("")}</div>`;
  }
  function problemBody(t) {
    return t.mode === "review"
      ? `<div class="report-intro"><h3>保留好的地方，调整小细节。</h3><p>以下为视觉点评示例，不是对当前上传照片的真实判断。</p></div><div class="box"><h3>做得好的地方</h3><p class="paragraph">底妆与肤色衔接自然，眉眼没有过度强调。保留轻薄底妆与柔和眉头。</p></div><div class="box"><h3>还可以调整</h3><p class="paragraph">示例：腮红边缘略集中。用干净刷子向外轻扫，少量补色；眼线末端避免一次拉得过长。</p></div><p class="fine-print">生成妆后图只作视觉点评，不推断真实产品或化妆手法。</p>`
      : `<div class="report-intro"><h3>${t.problem === "底妆" ? "先薄铺，再局部补足。" : "轻量修饰，让眼周更自然。"}</h3><p>针对${esc(t.problem || "黑眼圈")}的妆造建议示例，正式方案需结合照片与用户补充信息。</p></div>${(t.problem ===
        "底妆"
          ? [
              [
                "准备与上妆",
                "根据自己填写的肤质做好基础准备；少量分区上妆，不从照片诊断肤质。",
              ],
              [
                "局部调整",
                "先检查遮盖需求，局部少量补足。素颜照片不能证明底妆卡粉或脱妆。",
              ],
              ["薄层定妆", "只在易脱妆区域少量定妆，检查自然光下的颜色衔接。"],
            ]
          : [
              [
                "校正颜色",
                "选择适合可见色差的校色方向，先少量薄铺，不强行使用固定色号。",
              ],
              ["局部遮瑕", "沿需修饰区域轻点遮瑕，薄层叠加并柔化边缘。"],
              [
                "保留自然质感",
                "少量定妆，避免厚重堆积；此为化妆修饰建议，不判断病因。",
              ],
            ]
        )
          .map(
            ([n, s], i) =>
              `<div class="tutorial-step"><span>${i + 1}</span><div><h4>${n}</h4><p>${s}</p></div></div>`,
          )
          .join("")}`;
  }
  function result(t) {
    const tpl = getTemplate(t.templateId),
      isImage = ["makeup", "hair", "photo"].includes(t.kind);
    return `${header("任务结果", `${t.title} · ${t.seed ? "示例历史" : "已完成"}`)}<div class="content">${steps(4)}<div class="check-note">${icon("check")}完整结果已就绪 · ${t.cost}积分${t.seed ? "为历史示例" : "已核销"}</div><p class="fine-print">本页为原型示例内容，并非针对上传照片的真实生成或诊断。</p>${
      t.kind === "diagnosis"
        ? `<div class="chips" style="margin-top:15px">${[
            ["overview", "总体"],
            ["features", "五官"],
            ["hair", "发型"],
            ["color", "色彩"],
          ]
            .map(
              ([v, n]) =>
                `<button data-action="report-tab" data-id="${v}" class="${reportTab === v ? "active" : ""}">${n}</button>`,
            )
            .join(
              "",
            )}</div>${diagnosticBody()}<button class="secondary" data-category="makeup">去灵感看看适合的妆容 →</button>`
        : t.kind === "problem"
          ? problemBody(t)
          : `${t.kind !== "photo" ? `<div class="chips" style="margin-top:15px"><button data-action="result-tab" data-id="effect" class="${resultTab === "effect" ? "active" : ""}">效果示意</button><button data-action="result-tab" data-id="source" class="${resultTab === "source" ? "active" : ""}">原始照片</button><button data-action="result-tab" data-id="steps" class="${resultTab === "steps" ? "active" : ""}">${t.kind === "hair" ? "做发型步骤" : "化妆步骤"}</button></div>` : ""}${resultTab === "steps" && t.kind !== "photo" ? `<div class="report-section"><h3>${t.kind === "hair" ? "简单造型，按顺序来" : "跟着步骤，慢慢画"}</h3>${tutorialHtml(t.kind, t.templateId)}</div>` : `<div class="result-cover" style="margin-top:15px">${resultTab === "source" && t.kind !== "photo" ? `<img src="${taskPhotos.get(t.id) || assets.source}" alt="当前本机原图">` : tpl?.art ? templateVisual(tpl) : `<img src="${tpl?.img || assets.fresh}" alt="参考素材示意，不是本次生成">`}<span class="result-label">${resultTab === "source" && t.kind !== "photo" ? (taskPhotos.has(t.id) ? "本任务的本机照片，仅用于演示对比" : "示例原图；历史任务不保存用户原图") : "参考素材示意 · 并非本次模型生成"}</span></div>${t.kind === "photo" ? `<div class="box"><h3>写真风格说明</h3><p class="paragraph">${tpl?.desc || "对应所选模板的单人写真。"}${tpl?.id === "p4" ? "正式输出需匹配所选用途尺寸、画幅与背景。" : ""}</p></div>` : `<div class="box"><h3>${t.kind === "hair" ? "这份造型的重点" : "这份妆容的重点"}</h3><p class="paragraph">${tpl?.desc || ""}效果与步骤对应同一方案，保留本人面部结构。</p><button class="text-button" data-action="result-tab" data-id="steps">查看${t.kind === "hair" ? "做发型" : "化妆"}步骤 →</button></div>`}`}`
    }${isImage ? `<button class="primary" data-action="download" data-id="${t.id}">${icon("download")}保存示例素材</button>` : ""}<div class="chips" style="margin-top:13px"><button data-action="feedback-task" data-id="${t.id}">反馈效果</button><button data-action="retry" data-id="${t.id}">再次发起任务</button><button data-action="delete-task" data-id="${t.id}">删除记录</button></div></div>`;
  }
  function menu(id, name, i, small = "") {
    return `<button data-action="panel" data-id="${id}">${icon(i)}<span>${name}</span>${small ? `<small>${small}</small>` : ""}${icon("chevron")}</button>`;
  }
  function mine() {
    return `<header class="page-head"><div><h2>我的</h2><p>你的偏好与每一次尝试</p></div>${icon("user")}</header><div class="content"><section class="member-card"><div class="member-top"><img src="${assets.avatar}" alt="卡通头像"><div><h3>${esc(state.profile.name)}</h3><small>探索者 Lv.1 · 示例等级</small></div><button class="text-button" data-action="panel" data-id="profile">编辑</button></div><div class="member-bottom"><div><small>积分余额</small><strong>${state.balance}</strong></div><button data-action="panel" data-id="points">购买积分 →</button></div></section><div class="menu-group">${menu("profile", "个人资料", "user", "身高 / 体重 / 偏好")}${menu("favorites", "我的收藏", "heart", `${state.favorites.length}个模板`)}${menu("level", "用户等级", "sparkle", "规则说明")}</div><div class="menu-group">${menu("points", "积分中心", "coin", "余额与流水")}${menu("orders", "积分购买订单", "order")}${menu("invite", "分享与邀请", "gift", "双方获得积分")}${menu("feedback", "意见反馈", "feedback")}</div><p class="fine-print">微信昵称与卡通头像示意。资料和演示记录仅保存在本机浏览器，原型不读取微信账号、不发起真实支付。</p></div>`;
  }
  const packs = [
    { points: 100, price: 12 },
    { points: 300, price: 30 },
    { points: 1000, price: 80 },
  ];
  function panel() {
    const id = route.id;
    if (id === "profile")
      return `${header("个人资料")}<form id="profile-form" class="content"><p class="paragraph">填写自己愿意提供的信息，让后续妆造建议更贴近偏好。</p>${[
        ["name", "昵称", "text", "小美"],
        ["height", "身高（cm）", "number", "可选"],
        ["weight", "体重（kg）", "number", "可选"],
      ]
        .map(
          ([k, n, type, ph]) =>
            `<label class="form-field">${n}<input name="${k}" type="${type}" ${type === "number" ? 'min="1" max="400"' : ""} maxlength="24" value="${esc(state.profile[k])}" placeholder="${ph}"></label>`,
        )
        .join(
          "",
        )}<label class="form-field">性别<select name="gender"><option ${state.profile.gender === "女性" ? "selected" : ""}>女性</option><option ${state.profile.gender === "其他" ? "selected" : ""}>其他</option></select></label><label class="form-field">妆造偏好<input name="preference" maxlength="80" value="${esc(state.profile.preference)}" placeholder="例如：自然清透、法式、轻盈"></label><p class="fine-print">暂面向女性用户。身高、体重不从照片推断，留空也可以尝试任务。</p><button class="primary" type="submit" style="margin-top:20px">保存资料</button></form>`;
    if (id === "points")
      return `${header("积分中心", "余额、购买与积分流水")}<div class="content"><div class="member-card"><small>可用演示积分</small><div class="big-price">${state.balance}</div><p class="fine-print">首次注册赠100积分。本页价格仅为原型示例。</p></div>${sectionTitle("购买更多，单价更低")}<div class="pack-grid">${packs.map((p, i) => `<button class="pack ${i === packIndex ? "active" : ""}" data-action="pack" data-id="${i}"><strong>${p.points}</strong><small>积分</small><b>¥${p.price}</b><small>¥${(p.price / p.points).toFixed(2)}/积分</small></button>`).join("")}</div><button class="primary" data-action="buy">模拟购买 · ¥${packs[packIndex].price}</button><p class="fine-print">不会发起支付。点击只增加本机演示积分并产生示例订单；正式价格、有效期和退款规则待配置。</p>${sectionTitle("积分流水")}<div class="box ledger">${state.ledger
        .slice(0, 15)
        .map(
          (l) =>
            `<div class="row"><span>${esc(l.title)}<br><small>${esc(l.note || "演示记录")}</small></span><b style="color:${l.amount >= 0 ? "var(--sage)" : "var(--rose)"}">${l.amount > 0 ? "+" : ""}${l.amount}</b></div>`,
        )
        .join("")}</div></div>`;
    if (id === "orders")
      return `${header("积分购买订单")}<div class="content">${state.orders.length ? state.orders.map((o) => `<div class="box"><h3>${o.points}积分 · ¥${o.price}</h3><div class="row"><span>订单号</span><b>${esc(o.id)}</b></div><div class="row"><span>状态</span><b>模拟支付成功 · 已到账</b></div><p class="fine-print">本机演示订单，不是真实交易。</p></div>`).join("") : `<div class="empty">${icon("order")}<p>还没有积分购买记录。</p><button class="text-button" data-action="panel" data-id="points">体验模拟购买 →</button></div>`}</div>`;
    if (id === "favorites")
      return `${header("我的收藏")}<div class="content"><p class="paragraph" style="margin:12px 0 20px">收藏喜欢的模板，方便下次回来尝试。</p><div class="template-grid">${templates
        .filter((t) => state.favorites.includes(t.id))
        .map(card)
        .join(
          "",
        )}</div>${state.favorites.length ? "" : '<div class="empty">还没有收藏，去灵感看看吧。</div>'}</div>`;
    if (id === "invite")
      return `${header("分享与邀请")}<div class="content"><div class="invite-hero">${icon("gift")}<h3>把灵感，分享给朋友。</h3><p>朋友首次注册，双方获得积分奖励。<br>新用户100积分与邀请奖励分别记账。</p></div><div class="box"><h3>邀请规则示意</h3><ul class="list"><li>双方各20积分仅为演示数值。</li><li>已有用户、自邀与重复注册不发奖励。</li><li>正式奖励数量与上限待运营配置。</li></ul></div><button class="primary" data-action="invite">查看邀请分享内容</button><p class="fine-print">原型不分享给真实用户、不绑定邀请关系、不发真实奖励。</p></div>`;
    if (id === "feedback")
      return `${header("意见反馈")}<form id="feedback-form" class="content"><label class="form-field">反馈类型<select name="kind"><option>模型生成效果</option><option>产品功能建议</option><option>报告与步骤</option><option>积分与支付</option></select></label>${feedbackTask ? `<div class="check-note">关联任务：${esc(state.tasks.find((t) => t.id === feedbackTask)?.title || "任务")}</div>` : ""}<label class="form-field">说说你希望改进什么<textarea name="message" maxlength="1000" placeholder="例如：妆容步骤不够清楚，或想尝试更多发型……" required></textarea></label><button class="primary" type="submit">保存本机反馈</button><p class="fine-print">只存本机，不提交后台，不发送给其他人。</p>${
        state.feedback.length
          ? `<div class="box"><h3>已保存的反馈</h3>${state.feedback
              .slice(0, 5)
              .map(
                (f) =>
                  `<div class="row"><span>${esc(f.kind)}</span><b>${esc(f.message)}</b></div>`,
              )
              .join("")}</div>`
          : ""
      }</form>`;
    return `${header("等级规则")}<div class="content"><div class="box"><h3>探索者 Lv.1 · 示例展示</h3><p class="paragraph">“我的”保留用户等级入口。正式等级名称、升降规则与权益尚待确定，此处不承诺积分折扣或特权。</p></div></div>`;
  }
  function choose() {
    return `${header("选择要做的任务")}<div class="content"><h2 class="flow-title">照片已就绪，<br>你想先尝试什么？</h2><p class="flow-subtitle">不同任务会重新检查所需照片部位。</p><div class="menu-group">${Object.entries(
      kindNames,
    )
      .map(
        ([k, n]) =>
          `<button data-start="${k}">${icon(kindIcons[k])}<span>${n}</span>${icon("chevron")}</button>`,
      )
      .join("")}</div></div>`;
  }
  function render() {
    const top = app.scrollTop;
    const pages = {
      home,
      inspiration,
      tasks,
      mine,
      detail,
      upload,
      confirm: confirmPage,
      task: taskDetail,
      panel,
      choose,
    };
    app.innerHTML = (pages[route.name] || home)();
    app.scrollTop = top;
    let current = ["home", "inspiration", "tasks", "mine"].includes(route.name)
      ? route.name
      : ["task"].includes(route.name)
        ? "tasks"
        : route.name === "panel"
          ? "mine"
          : draft?.origin || "home";
    $("#tabbar").innerHTML = [
      ["home", "home", "首页"],
      ["inspiration", "flower", "灵感"],
      ["tasks", "task", "任务"],
      ["mine", "user", "我的"],
    ]
      .map(
        ([k, i, n]) =>
          `<button data-nav="${k}" class="${current === k ? "active" : ""}" aria-current="${current === k ? "page" : "false"}">${icon(i)}<span>${n}</span></button>`,
      )
      .join("");
    document
      .querySelectorAll(".intro-tabs button")
      .forEach((b) => b.classList.toggle("active", b.dataset.nav === current));
    const index = {
      home: 0,
      inspiration: 0,
      detail: 0,
      choose: 0,
      upload: 1,
      confirm: 2,
      task:
        state.tasks.find((t) => t.id === route.id)?.status === "done" ? 4 : 3,
      tasks: 3,
      mine: 0,
      panel: 0,
    }[route.name];
    $("#flow-guide").innerHTML = [
      ["选择需求或模板", "从首页开始，或到灵感找风格"],
      ["上传与检查照片", "使用本人照片，必要时补充"],
      ["确认本次积分", "明示交付，系统失败返还"],
      ["任务中心跟踪", "离开页面，也能恢复进度"],
      ["查看结果与步骤", "报告、效果图与操作教程"],
    ]
      .map(
        ([n, s], i) =>
          `<div class="guide-step ${i === index ? "active" : ""}"><span class="number">0${i + 1}</span><div><strong>${n}</strong><small>${s}</small></div></div>`,
      )
      .join("");
  }
  function start(kind, templateId) {
    draft = {
      kind,
      templateId: templateId || null,
      mode: "bare",
      problem: "黑眼圈",
      consent: false,
      origin: ["home", "inspiration", "tasks", "mine"].includes(route.name)
        ? route.name
        : "home",
    };
    reportTab = "overview";
    resultTab = "effect";
    if (["hair", "makeup", "photo"].includes(kind) && !templateId) {
      filter = kind;
      favoriteOnly = false;
      search = "";
      nav("inspiration");
    } else go("upload");
  }
  function setExample() {
    photo = { url: assets.source, example: true };
    if (route.name === "home") {
      go("choose");
    } else render();
  }
  function openTemplate(id) {
    const t = getTemplate(id);
    draft = {
      kind: t.kind,
      templateId: id,
      mode: "bare",
      problem: "黑眼圈",
      consent: false,
      origin: route.name === "home" ? "home" : "inspiration",
    };
    go("detail", { id });
  }
  function resumeTask(t) {
    const end = 7800,
      elapsed = Date.now() - t.createdAt;
    const ticks = [
      { ms: 600, status: "processing", stage: 1 },
      { ms: 2700, status: "processing", stage: 2 },
      { ms: 5000, status: "processing", stage: 3 },
      { ms: end, status: t.fail ? "failed" : "done", stage: 4 },
    ];
    const scheduled = [];
    const apply = (tick) => {
      const live = state.tasks.find((x) => x.id === t.id);
      if (!live || !["queued", "processing"].includes(live.status)) return;
      live.status = tick.status;
      live.stage = tick.stage;
      if (tick.status === "failed") {
        state.balance += live.cost;
        state.ledger.unshift({
          title: `任务失败返还 · ${live.title}`,
          amount: live.cost,
          note: "本次预占积分已返还",
        });
      }
      if (tick.status === "done")
        state.ledger.unshift({
          title: `任务已交付 · ${live.title}`,
          amount: 0,
          note: "原预占已核销，无额外扣减",
        });
      save();
      if (
        ["home", "tasks", "task", "mine", "confirm"].includes(route.name) ||
        (route.name === "panel" && route.id === "points")
      )
        render();
    };
    const past = ticks.filter((x) => x.ms <= elapsed).at(-1);
    if (past) apply(past);
    if (["queued", "processing"].includes(t.status)) {
      ticks
        .filter((x) => x.ms > elapsed)
        .forEach((tick) =>
          scheduled.push(setTimeout(() => apply(tick), tick.ms - elapsed)),
        );
    }
    timers.set(t.id, scheduled);
  }
  const taskPhotos = new Map();
  function submitTask() {
    if (route.name !== "confirm" || !draft || !photo || !draft.consent) return;
    if (state.profile.gender !== "女性") {
      toast("目前暂面向女性用户，未扣除积分。");
      return;
    }
    if ($("#demo-bad-photo").checked) {
      toast("演示照片检查未通过，请更换照片。");
      go("upload");
      return;
    }
    const cost = draftCost();
    if (state.balance < cost) {
      toast("积分不足，请先到积分中心补充。");
      return;
    }
    const t = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: draft.kind,
      title: draftTitle(),
      templateId: draft.templateId,
      mode: draft.mode,
      problem: draft.problem,
      status: "queued",
      stage: 0,
      cost,
      createdAt: Date.now(),
      fail: $("#demo-fail").checked,
    };
    $("#demo-fail").checked = false;
    state.balance -= cost;
    state.ledger.unshift({
      title: `任务预占 · ${t.title}`,
      amount: -cost,
      note: "成功后核销，失败返还",
    });
    state.tasks.unshift(t);
    taskPhotos.set(t.id, photo.url);
    save();
    draft = null;
    stack = [{ name: "tasks" }];
    route = { name: "task", id: t.id };
    render();
    app.scrollTop = 0;
    resumeTask(t);
  }
  function cancelTask(id) {
    const t = state.tasks.find((x) => x.id === id);
    if (!t || t.status !== "queued") {
      toast("任务已开始处理，不能取消排队。");
      return;
    }
    for (const timer of timers.get(id) || []) clearTimeout(timer);
    t.status = "cancelled";
    state.balance += t.cost;
    state.ledger.unshift({
      title: `排队取消返还 · ${t.title}`,
      amount: t.cost,
      note: "已取消，不再处理",
    });
    save();
    render();
    toast(`${t.cost}积分已返还。`);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.nav) {
      nav(b.dataset.nav);
      return;
    }
    if (b.dataset.category) {
      filter = b.dataset.category;
      search = "";
      favoriteOnly = false;
      nav("inspiration");
      return;
    }
    if (b.dataset.start) {
      start(b.dataset.start);
      return;
    }
    if (b.dataset.demo) {
      if (b.dataset.demo === "makeup") {
        openTemplate("m1");
      } else start(b.dataset.demo);
      return;
    }
    const action = b.dataset.action,
      id = b.dataset.id;
    if (action === "back") {
      back();
      return;
    }
    if (action === "template") {
      openTemplate(id);
      return;
    }
    if (action === "favorite") {
      state.favorites = state.favorites.includes(id)
        ? state.favorites.filter((v) => v !== id)
        : [...state.favorites, id];
      save();
      render();
      return;
    }
    if (action === "favorites") {
      filter = "all";
      favoriteOnly = true;
      search = "";
      nav("inspiration");
      return;
    }
    if (action === "toggle-favorites") {
      favoriteOnly = id === "saved";
      render();
      return;
    }
    if (action === "use-template") {
      const t = getTemplate(id);
      draft = {
        kind: t.kind,
        templateId: id,
        mode: "bare",
        problem: "黑眼圈",
        consent: false,
        origin: draft?.origin || "inspiration",
      };
      go("upload");
      return;
    }
    if (action === "pick-home" || action === "pick") {
      $("#photo-file").value = "";
      $("#photo-file").click();
      return;
    }
    if (action === "example" || action === "example-home") {
      setExample();
      return;
    }
    if (action === "choose") {
      go("choose");
      return;
    }
    if (action === "mode") {
      draft.mode = id;
      render();
      return;
    }
    if (action === "problem") {
      draft.problem = id;
      render();
      return;
    }
    if (action === "confirm") {
      if (!photo || !draft.consent) return;
      if ($("#demo-bad-photo").checked) {
        toast("演示检查：面部被遮挡，请换图后继续。");
        render();
        return;
      }
      go("confirm");
      return;
    }
    if (action === "submit") {
      submitTask();
      return;
    }
    if (action === "task") {
      reportTab = "overview";
      resultTab = "effect";
      go("task", { id });
      return;
    }
    if (action === "cancel") {
      cancelTask(id);
      return;
    }
    if (action === "task-filter") {
      taskFilter = id;
      render();
      return;
    }
    if (action === "report-tab") {
      reportTab = id;
      render();
      app.scrollTop = 0;
      return;
    }
    if (action === "result-tab") {
      resultTab = id;
      render();
      app.scrollTop = 0;
      return;
    }
    if (action === "retry") {
      const t = state.tasks.find((x) => x.id === id);
      start(t.kind, t.templateId);
      draft.mode = t.mode || "bare";
      draft.problem = t.problem || "黑眼圈";
      render();
      return;
    }
    if (action === "panel") {
      if (id === "feedback") feedbackTask = null;
      go("panel", { id });
      return;
    }
    if (action === "feedback-task") {
      feedbackTask = id;
      go("panel", { id: "feedback" });
      return;
    }
    if (action === "delete-task") {
      if (!window.confirm("从本机原型中删除这条任务记录？")) return;
      state.tasks = state.tasks.filter((t) => t.id !== id);
      taskPhotos.delete(id);
      save();
      nav("tasks");
      toast("本机任务记录已删除。");
      return;
    }
    if (action === "pack") {
      packIndex = Number(id);
      render();
      return;
    }
    if (action === "buy") {
      if (route.name !== "panel" || route.id !== "points") return;
      const p = packs[packIndex];
      state.balance += p.points;
      state.orders.unshift({
        id: `DEMO-${Date.now()}`,
        points: p.points,
        price: p.price,
      });
      state.ledger.unshift({
        title: "模拟购买到账",
        amount: p.points,
        note: `¥${p.price}为演示价格，未真实支付`,
      });
      save();
      go("panel", { id: "orders" });
      toast(`已增加${p.points}演示积分，未发生真实支付。`);
      return;
    }
    if (action === "invite") {
      toast(
        "分享内容示意：来小美妆主尝试新妆发。首次注册赠100积分，邀请奖励另计。原型不会发送。",
      );
      return;
    }
    if (action === "download") {
      const t = getTemplate(state.tasks.find((t) => t.id === id)?.templateId);
      if (!t?.img) {
        toast("当前为风格示意卡，没有真实生成照片可保存。");
        return;
      }
      const a = document.createElement("a");
      a.href = t.img;
      a.download = `${t.title}-原型参考素材.${t.img.endsWith(".png") ? "png" : "jpg"}`;
      a.click();
      toast("已保存参考素材示例，并非本次生成结果。");
      return;
    }
    if (action === "reset") {
      for (const ids of timers.values()) ids.forEach(clearTimeout);
      timers.clear();
      state = seed();
      save();
      photo = null;
      draft = null;
      taskPhotos.clear();
      $("#demo-bad-photo").checked = false;
      $("#demo-fail").checked = false;
      filter = "all";
      search = "";
      favoriteOnly = false;
      nav("home");
      toast("已重置为100演示积分。");
      return;
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "photo-consent") {
      draft.consent = e.target.checked;
      render();
    }
    if (e.target.id === "demo-bad-photo" && route.name === "upload") render();
    if (e.target.id === "task-kind") {
      taskKind = e.target.value;
      render();
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "search") {
      search = e.target.value;
      const list = templates.filter(
        (t) =>
          (filter === "all" || t.kind === filter) &&
          (!favoriteOnly || state.favorites.includes(t.id)) &&
          `${t.title}${t.sub}${t.tags.join("")}`.includes(search),
      );
      $("#template-grid").innerHTML = list.map(card).join("");
      $("#search-empty").hidden = !!list.length;
    }
  });
  $("#photo-file").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast("请选择JPEG、PNG或WebP图片。");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast("本机原型请使用10MB以内的照片。");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      photo = { url, example: false };
      if (route.name === "home") go("choose");
      else render();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      toast("这张图片无法读取，请换一张。");
    };
    image.src = url;
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id === "profile-form") {
      e.preventDefault();
      const f = new FormData(e.target);
      state.profile = {
        name: String(f.get("name")).trim() || "小美",
        height: String(f.get("height")),
        weight: String(f.get("weight")),
        gender: String(f.get("gender")),
        preference: String(f.get("preference")).trim(),
      };
      save();
      nav("mine");
      toast("资料已保存到本机原型。");
    }
    if (e.target.id === "feedback-form") {
      e.preventDefault();
      const f = new FormData(e.target),
        message = String(f.get("message")).trim();
      if (!message) return;
      state.feedback.unshift({
        kind: String(f.get("kind")),
        message,
        taskId: feedbackTask,
      });
      save();
      render();
      toast("反馈只保存在本机，未提交后台。");
    }
  });
  render();
  state.tasks
    .filter((t) => ["queued", "processing"].includes(t.status))
    .forEach(resumeTask);
})();
