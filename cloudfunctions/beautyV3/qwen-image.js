// Historical Qwen adapter, retained for offline comparison scripts only.
const {validatePNG} = require('./png-image');
const MODEL = 'qwen-image-3.0-pro';
const IMAGE_CONFIG = {imageProvider:'dashscope', imageModel:MODEL};

const {imageData}=require('./image-input');

function createImageGenerator(cloud, env, transport) {
  const key = env.DASHSCOPE_API_KEY || env.QWEN_API_KEY || '';
  const endpoint = env.MAKEOVER_IMAGE_ENDPOINT || new URL(
    '/api/v1/services/aigc/multimodal-generation/generation',
    env.DASHSCOPE_BASE_URL || 'https://dashscope.aliyuncs.com',
  ).href;
  return {
    ready: task => Boolean(key && !key.includes('你的') && /^cloud:\/\/[^/\s]+\/[^?\s]+$/.test(task?.template?.referenceFileID || '')),
    async validateReference(task) {
      try {
        if (!this.ready(task)) throw new Error();
        const file = await cloud.downloadFile({fileID:task.template.referenceFileID});
        imageData(file.fileContent);
      } catch (_) { throw new Error('模板参考图不可用，请稍后再试'); }
    },
    async generate(task, budget) {
      if (!this.ready(task)) throw new Error('Qwen服务或模板参考图尚未配置');
      const prompt = task.template.prompt;
      if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('模板换人提示词缺失');
      // Portraits edit the template base; the subject contributes facial identity.
      // Hair/makeup continue editing the subject with a separate style reference.
      const portrait=task.type==='portrait';
      const inputs = await budget.run(() => Promise.all([
        cloud.downloadFile({fileID:portrait?task.template.referenceFileID:task.fileID}),
        cloud.downloadFile({fileID:portrait?task.fileID:task.template.referenceFileID}),
      ]));
      const keep = task.type === 'hair'
          ? '仅改变头发及必要发饰，保留本人五官、脸型、肤色、妆容、表情、衣着和背景。'
          : '仅改变妆容，保留本人五官结构、脸型、发型、肤色、衣着和背景。';
      const instruction=portrait
        ? '编辑图1。图1是待编辑的写真模板底图，图2是本人照片，仅提供面部身份参考。将图1人物的面部替换为图2本人的眉眼、鼻唇及脸部特征，保留本人的辨识度，不沿用模板模特的面孔。保留图1原有发型、发饰、服装、头部与身体姿态、表情、手势、背景、光照、机位及构图；只在面部与颈部衔接处做必要融合。不要把图2的发型、衣物或背景带入图1，不改变模板拍摄场景，不新增人物。以图1的实际视觉内容为准，不按文字重建模板。'
        : '图1是本人唯一身份和五官来源；图2仅供模板风格参考，不复制参考模特面孔。\n'+keep+'\n'+prompt;
      const body = {
        model:MODEL,
        input:{messages:[{role:'user', content:[
          ...inputs.map(file => ({image:imageData(file.fileContent)})),
          {text:instruction+'\n只生成一张效果图，不生成原图栏、拼图或文字报告。'},
        ]}]},
        parameters:{size:'1152*1536', n:1, watermark:false, prompt_extend:false, enable_thinking:false},
      };
      const response = await budget.run(() => transport(endpoint, body, key, Math.min(35000, budget.remaining())));
      const content = response?.output?.choices?.[0]?.message?.content;
      const image = Array.isArray(content) && content.find(item => typeof item?.image === 'string');
      if (response?.code || !image) throw new Error('模型没有返回有效图片');
      let target;
      try { target = new URL(image.image); } catch (_) { throw new Error('模型返回图片地址异常'); }
      if (target.protocol !== 'https:' || target.username || target.password ||
          !/(^|\.)aliyuncs\.com$|(^|\.)alicdn\.com$/.test(target.hostname))
        throw new Error('模型返回图片地址异常');
      const bytes = await budget.run(() => transport(target.href, undefined, undefined, Math.min(5000, budget.remaining())));
      return validatePNG(bytes);
    },
  };
}
module.exports = {createImageGenerator, imageData, IMAGE_CONFIG};
