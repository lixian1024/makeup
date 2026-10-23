# Qwen Image 3.0 Pro 模板人脸替换接口核验

核验日期：2026-10-21。目标是编辑已有写真模板，使用本人照片提供面部身份，保留模板构图。

## 官方接口结论

- `qwen-image-3.0-pro` 同时支持文生图与多图编辑；DashScope同步接口本身就能编辑，无需换模型。
- 当前代码地址 `POST https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation` 可继续使用。3.0支持1至3张输入图，顺序对应图1、图2等。
- OpenAI兼容方式使用 `/compatible-mode/v1/images/generations` 并传 `image`（可为数组）；官方明确不是 `/images/edits`，不支持multipart或mask参数。
- 同步、异步和兼容方式的模型能力一致；改异步不能改善面部身份保留。当前保持原同步流程和37秒预算。

来源：[图像生成与编辑 API](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference)。

## 本轮实现

写真先传模板底图，再传本人照；指令明确编辑图1、用图2面部身份替换模板面孔。要求保留模板发型、服装、姿态、表情、背景、光线和构图，不把本人照的衣着背景带入模板。照片内容优先，不再附加旧模板提示词中相反的图号定义。

```json
{
  "model": "qwen-image-3.0-pro",
  "input": {"messages": [{"role": "user", "content": [
    {"image": "<模板图URL或Base64>"},
    {"image": "<本人照片URL或Base64>"},
    {"text": "编辑图1。图1是模板底图；图2仅提供本人面部身份。替换模板人物面部，保留模板服装、姿态、背景及构图。"}
  ]}]},
  "parameters": {"size": "1152*1536", "n": 1, "watermark": false, "prompt_extend": false, "enable_thinking": false}
}
```

官方编辑指南建议明确多图角色与具体变更。此处“模板第一张、本人第二张”是本项目为避免歧义采用的输入约定，不是官方规定的唯一顺序。[编辑指南](https://help.aliyun.com/zh/model-studio/qwen-image-edit-guide)。

未找到专门保证精准换脸或锁定模板其他像素的参数。多图编辑仍是生成模型，必须分别验收模板保留、面部辨识度和非目标区域变化；接口200和图片可解码不能证明视觉质量合格。本轮真实证据位于 `output/five-modules-max-20261021/`。

## 2026-10-22 去模板原面孔方案补测

沿用Seedream方案的本地预处理：模板去原面孔＋本人面部裁切。输入文件哈希与Seedream实验一致，仅在Qwen提示词中说明填补留空脸部，不使用Seedream框选语法。Qwen经现有百炼双图编辑接口单次完成，总27.374秒（预处理2.934、模型24.109、下载0.280），输出1152×1536 PNG；37秒预算不变。

人工目视模板服装、手势、茶席和背景构图保留较好，面部比旧的未去原脸Qwen输出更接近本人，但细节仍有差异。Qwen更保留模板头部角度，Seedream更正面；单张样本不作模型总体排名。两模型分辨率和提示词也不同，不能视为严格单变量对照。当前默认写真配置未切换。

记录：`output/qwen-masked-portrait-20261022/result.json`；四列对照追加在`output/five-modules-evidence-20261022/`验收页。未重新调用Seedream。
