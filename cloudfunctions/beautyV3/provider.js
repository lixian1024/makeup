const https = require("https");
const { text, validateResult } = require("./contracts");
const {createSeedreamGenerator,SEEDREAM_CONFIG}=require('./seedream-image');
const { createBudget, GENERATION_BUDGET_MS } = require("./latency-budget");
const {textModel,requestObject}=require('./text-model');
const {normalizeDiagnosis,normalizeReview,normalizeTutorial}=require('./report-content');
const {assembleDiagnosis,assembleReview}=require('./evidence-report');
const {DIAGNOSIS_PROMPT,REVIEW_PROMPT}=require('./report-prompts');
function request(url, body, key, timeout = 85000) {
  let deadline;
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.protocol !== "https:")
      return reject(new Error("服务地址必须使用 HTTPS"));
    const req = https.request(
      target,
      {
        method: body ? "POST" : "GET",
        headers: body
          ? {
              "Content-Type": "application/json",
              Authorization: "Bearer " + key,
            }
          : {},
        timeout,
      },
      (res) => {
        if ([301, 302, 307, 308].includes(res.statusCode))
          return reject(new Error("服务返回了非预期的跳转"));
        const chunks = [];
        let bytes = 0;
        res.on("data", (b) => {
          bytes += b.length;
          if (bytes > 20 * 1024 * 1024) {
            req.destroy(new Error("服务返回数据过大"));
            return;
          }
          chunks.push(b);
        });
        res.on("end", () => {
          if (res.statusCode < 200 || res.statusCode >= 300)
            return reject(Object.assign(new Error("模型服务暂时不可用，请稍后重试"),{statusCode:res.statusCode}));
          try {
            resolve(
              body
                ? JSON.parse(Buffer.concat(chunks).toString())
                : Buffer.concat(chunks),
            );
          } catch (_) {
            reject(new Error("模型返回格式异常"));
          }
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("服务超时，请稍后重试"),{code:'ETIMEDOUT'})));
    req.on("error", reject);
    // Socket inactivity alone cannot bound providers that keep sending heartbeat bytes.
    deadline = setTimeout(() => req.destroy(Object.assign(new Error("服务超时，请稍后重试"),{code:'ETIMEDOUT'})), timeout);
    if (body) req.write(JSON.stringify(body));
    req.end();
  }).finally(() => clearTimeout(deadline));
}
function createProvider(cloud, env = process.env, transport = request, reporting) {
  const key = env.DASHSCOPE_API_KEY || env.QWEN_API_KEY || "";
  const endpoint =
    (
      env.DASHSCOPE_BASE_URL ||
      "https://dashscope.aliyuncs.com/compatible-mode/v1"
    ).replace(/\/$/, "") + "/chat/completions";
  const model = textModel(env);
  const url = async (fileID) => {
    const r = await cloud.getTempFileURL({ fileList: [fileID] });
    const f = r.fileList && r.fileList[0];
    if (!f || !f.tempFileURL) throw new Error("图片不可用，请重新上传");
    return f.tempFileURL;
  };
  const images=createSeedreamGenerator(cloud,env,transport);
  const json = async (prompt, fileID, extraImages = [], budget = createBudget(15000), maxTokens, accept) => {
    const content = fileID
      ? [
          { type: "image_url", image_url: { url: await budget.run(() => url(fileID)) } },
          ...extraImages.map(src => ({type: "image_url", image_url: {url: src}})),
          { type: "text", text: prompt },
        ]
      : prompt;
    return requestObject(transport,
      endpoint,
      {
        model,
        messages: [{ role: "user", content }],
        response_format: { type: "json_object" },
        stream: false,
        enable_thinking: false,
        ...(maxTokens ? {max_tokens:maxTokens} : {}),
      },
      key,
      budget,
      accept,
    );
  };
  const uploadReports = async (task, panels, budget, analysis, version, geometryEngine) => {
    const uploaded = [];
    try {
      for (const panel of panels) {
        if (!Buffer.isBuffer(panel.bytes) || !panel.bytes.length) throw new Error('报告图片生成失败');
        const file = await budget.run(() => cloud.uploadFile({
          cloudPath:`beauty-results/${task.openid}/${task.id}-${panel.key}.png`, fileContent:panel.bytes,
        }), late => cloud.deleteFile({fileList:[late.fileID]}));
        uploaded.push({key:panel.key,title:panel.title,imageFileID:file.fileID});
      }
      return {...analysis,reports:uploaded,imageFileID:uploaded[0].imageFileID,reportVersion:version,
        ...(geometryEngine ? {geometryEngine} : {})};
    } catch (error) {
      await Promise.allSettled(uploaded.map(row => cloud.deleteFile({fileList:[row.imageFileID]})));
      throw error;
    }
  };
  return {
    imageConfig: SEEDREAM_CONFIG,
    imageConfigFor: ()=>SEEDREAM_CONFIG,
    reportReadiness: () => createBudget(8000).run(() => (reporting || require("./diagnosis-report")).runtimeCheck()),
    ready: (info) => Boolean(key && !key.includes("你的") &&
      (!["hair", "makeup", "portrait"].includes(info && info.type) ||
        images.ready(info))),
    remove: async (fileID) => {
      if (!fileID) return;
      const result = await cloud.deleteFile({ fileList: [fileID] });
      const file = result?.fileList?.find(item => item.fileID === fileID);
      // wx-server-sdk maps STORAGE_FILE_NONEXIST to -503003.
      if (!file || ![0, -503003].includes(file.status)) throw new Error("文件回收失败，等待下次重试");
    },
    outputFiles: task => {
      if (!["hair", "makeup", "portrait", "diagnosis", "problem"].includes(task.type)) return [];
      const marker = task.fileID.indexOf("/beauty-inputs/");
      if (marker < 0) return [];
      const root = task.fileID.slice(0, marker);
      if (task.type === "diagnosis") return ["overall","features","hair","color"].map(key => `${root}/beauty-results/${task.openid}/${task.id}-${key}.png`);
      if (task.type === "problem") return [`${root}/beauty-results/${task.openid}/${task.id}-review.png`];
      return ["png", "jpg"].map(ext => `${root}/beauty-results/${task.openid}/${task.id}.${ext}`);
    },
    url,
    async urls(fileIDs) {
      const unique = [...new Set(fileIDs)], links = new Map();
      // Bound both batch size and concurrency for a full 120-template catalog.
      for (let i = 0; i < unique.length; i += 50) {
        const batch = unique.slice(i, i + 50);
        const response = await cloud.getTempFileURL({fileList:batch});
        for (const fileID of batch) {
          const file = response.fileList?.find(f => f.fileID === fileID);
          if (!file?.tempFileURL || (file.status !== undefined && file.status !== 0))
            throw new Error("模板图片不可用，请稍后重试");
          links.set(fileID, file.tempFileURL);
        }
      }
      return links;
    },
    async check(fileID, info) {
      if (["hair", "makeup", "portrait"].includes(info.type))
        await images.validateReference(info);
      const downloaded = await cloud.downloadFile({ fileID });
      const bytes = downloaded.fileContent;
      if (!bytes || bytes.length > 10 * 1024 * 1024)
        throw new Error("请使用 10MB 以内的照片");
      const prompt = [
        "检查用户本人单人照片是否满足任务输入条件。不要识别身份或从外貌推断性别。",
        "任务：" +
          info.title +
          "；要求：" +
          ((info.template && info.template.requirements) ||
            "正脸、五官和完整头部清晰，光线自然、无明显滤镜。整体照片可用，人脸过小或模糊时需补面部图。"),
        info.type === "diagnosis"
          ? "需完整头发可见，色彩无明显偏色。发际线被刘海遮住可通过，但报告不得估算三庭。"
          : "",
        info.type === "hair" ? "必须头顶头发清晰无帽子遮挡。" : "",
        info.type === "makeup" ? "须素颜或淡妆，浓妆或结构美颜需换图。" : "",
        info.type === "problem"
          ? "当前任务仅为妆后点评。必须上传已完成妆容的本人照片，底妆、眉眼、唇妆需清晰可见；素颜或无法辨认妆容时检查不通过，提示上传清晰妆后照片。"
          : "",
        '只输出JSON {"passed":true或false,"message":"具体原因或可用说明"}，多人、无脸、严重遮挡、模糊不通过。',
      ].join("\n");
      return json(prompt,fileID,[],createBudget(15000),240,value=>{
        if(typeof value.passed!=='boolean')throw Object.assign(new Error('照片检查结果格式异常'),{code:'INVALID_MODEL_JSON'});
        return value;
      });
    },
    async generate(task, execution = {}) {
      if (task.type === "problem" && task.mode !== "after")
        throw new Error("当前仅支持妆后点评，请重新上传妆后照片");
      const imageTask = ["hair", "makeup", "portrait"].includes(task.type);
      const budget = createBudget(Math.min(imageTask || task.type === "diagnosis" ? GENERATION_BUDGET_MS : 24000, (execution.deadline || Infinity) - Date.now()));
      if (task.type === "diagnosis" || task.type === "problem") {
        const renderer=reporting || require('./diagnosis-report');
        const downloaded=await budget.run(()=>cloud.downloadFile({fileID:task.fileID}));
        const photo=await budget.run(()=>renderer.decodePhoto(downloaded.fileContent));
        const geometry=await budget.run(()=>renderer.detect(photo));
        if(task.type==='diagnosis'){
          const closeup=renderer.faceEvidence?await budget.run(()=>renderer.faceEvidence(photo,geometry)):null;
          const raw=await json(DIAGNOSIS_PROMPT,task.fileID,closeup?[closeup]:[],budget,1800);
          const analysis=validateResult('diagnosis',normalizeDiagnosis(assembleDiagnosis(raw)));
          const panels=await budget.run(()=>renderer.renderReports(photo,analysis,geometry));
          if(panels.length!==4 || ['overall','features','hair','color'].some((key,i)=>panels[i].key!==key))throw new Error('面部报告图片不完整');
          return uploadReports(task,panels,budget,analysis,'layered-v2',geometry.engine);
        }
        const raw=await json(REVIEW_PROMPT,task.fileID,[],budget,850);
        const analysis=validateResult('problem',normalizeReview(assembleReview(raw)));
        const panel=await budget.run(()=>renderer.renderReviewReport(photo,analysis,geometry));
        if(panel?.key!=='review')throw new Error('妆后点评报告图片不完整');
        return uploadReports(task,[panel],budget,analysis,'review-v1');
      }
      const template = task.template;
      const bytes = await images.generate(task, budget);
      const extension = "png";
      const uploaded = await budget.run(() => cloud.uploadFile({
        cloudPath: `beauty-results/${task.openid}/${task.id}.${extension}`,
        fileContent: bytes,
      }), late => cloud.deleteFile({fileList: [late.fileID]}));
      return { summary: template.name, steps: [], imageFileID: uploaded.fileID };
    },
    async tutorial(task, execution = {}) {
      const budget = createBudget(Math.min(28000, (execution.deadline || Infinity) - Date.now()));
      const resultURL = await budget.run(() => url(task.result.imageFileID));
      const tutorial = await json(
          "只基于可见外观给出中文妆发建议，不推断身份、年龄、职业、性格、健康，不做颜值评分或医疗建议，不编造不可见特征。仅返回合法JSON。" +
            `为“${task.template.name}”生成与本次效果一致的${task.type === "hair" ? "简单做发型" : "化妆"}步骤。模板要求：${text(task.template.prompt, 1600)}。图1为本人原照，图2为本次实际生成效果；以图2实际可见妆发为准，不编造未实现细节。发型先说明长度可行性：接发、假发修剪或剪烫染只给专业咨询要求，不指导用户自己接发或剪假发；居家步骤仅整理现有头发。禁止凑固定毫米、厘米或数字比例，用原生轮廓作相对落点。不得虚构效果图的细小肤质。妆容写清用品类型、颜色、用量、落点、动作和理由。给出3到5步，summary写60至90字，每步action写60至100字，说明准备、用量、具体手法和检查方法，tools不超过30字。结构：{"summary":"效果要点","steps":[{"title":"步骤名称","tools":"所需用品或工具","action":"具体动作和理由"}]}。`+
            (task.type==='hair'?'本任务仅提供发型步骤，禁止底妆、眼影、腮红、修容或唇妆步骤。对照原照和结果说明现有长度能否实现；变长必须留长、假发或接发，不能声称靠修剪或热工具把短发变长。':'本任务只提供彩妆操作，不安排剪烫染、接发或发型步骤。'),
          task.fileID,
          [resultURL],
          budget,
          1800,
        );
      const scoped=normalizeTutorial(task.type,tutorial);
      validateResult(task.type, {...scoped, imageFileID:task.result.imageFileID});
      return scoped;
    },
  };
}
module.exports = { createProvider, request };
