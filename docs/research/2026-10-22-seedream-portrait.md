# 2026-10-22 模板写真人脸替换：Seedream 接口与实测

## 当前接入：火山引擎直连

用户指定文本统一Max、生图统一Flash且不经过OpenRouter后，本地生产provider改为火山方舟`POST https://ark.cn-beijing.volces.com/api/v3/images/generations`，`Authorization: Bearer ARK_API_KEY`，模型`doubao-seedream-5-0-flash-260915`。三类图片任务统一该入口；照片检查/分析/点评/教程仍走DashScope的`qwen3.8-max`。

请求使用`image:[dataURL,dataURL]`、`size:"864x1152"`、`response_format:"b64_json"`、`output_format:"png"`、`watermark:false`。官方明确支持显式宽高且本尺寸满足最低总像素要求；1K用于维持原约40秒目标，不据此承诺固定延迟。写真沿用已验证的模板去原面孔和本人面部裁切；妆发保留完整本人原照为底图。原生接口支持指定PNG，与下列历史OpenRouter参数不同。

来源：[火山图像生成API](https://docs.volcengine.com/docs/ark/image-generation-api?lang=en)、[Seedream 5.0模型能力与ID](https://docs.volcengine.com/docs/ark/seedream-5-0-pro?lang=zh)。直接火山调用已在用户填好Key后完成：写真完整流程25.296秒、图片接口12.081秒，返回864×1152 PNG；换发型与试妆图片接口分别9.801秒、约11秒，完整业务耗时26.243与29.305秒。五模块共12次真实请求全部完成；详细以`output/five-modules-volcengine-20261022/`记录为准。下列OpenRouter历史费用、耗时和成片不能归为本次直连的测试结果。

## 历史接入：OpenRouter

OpenRouter 专用图片接口为 `POST https://openrouter.ai/api/v1/images`，模型ID为 `bytedance-seed/seedream-5-0-pro` 或 `bytedance-seed/seedream-5-0-flash`。参考图放在 `input_references` 中，允许URL或Base64。本轮固定 `provider.only=["seed"]`、禁用供应商回退。Seedream端点不能设置 `output_format`；返回 `data[].b64_json` 及可选 `media_type`，须按真实字节解码JPEG/PNG等栅格格式。

来源：[OpenRouter图片API](https://openrouter.ai/docs/guides/overview/multimodal/image-generation)、[官方SDK响应schema](https://github.com/OpenRouterTeam/typescript-sdk/blob/main/src/models/imagegenerationresponse.ts)、[官方图片实测与格式控制能力](https://openrouter.ai/blog/insights/image-generation-models-compared/)。

5.0 Pro/Flash 支持提示词内的 `<bbox>x1 y1 x2 y2</bbox>`，坐标按所在图片宽高归一化到0–999。没有在所查接口找到原生像素mask、face_id、身份强度或非目标像素锁定参数。该定位能力不能等同专门的换脸保证。

来源：[Seedream交互编辑指南](https://docs.volcengine.com/docs/ark/seedream-5-0-pro-editing-guide?lang=en)。

## 本轮最终方案

为减少模板模特面孔与本人身份的竞争，先本地检测模板人脸，按面部位置生成肤色占位；本人面部从原照直接裁切放大。以去原面孔的模板作图1，本人裁切作图2，用脸框约束编辑。下列框值仅为格式示意，代码实际独立检测，不能复制到别的模板。

```json
{
  "model": "bytedance-seed/seedream-5-0-flash",
  "prompt": "编辑图1<bbox>413 115 598 266</bbox>内的人脸，替换为图2本人的脸；图2是唯一身份参考，保持图1服装、姿态和背景构图。",
  "input_references": [
    {"type": "image_url", "image_url": {"url": "<去除原面孔的模板data URL>"}},
    {"type": "image_url", "image_url": {"url": "<本人面部裁切data URL>"}}
  ],
  "resolution": "1K",
  "aspect_ratio": "3:4",
  "n": 1,
  "provider": {"only": ["seed"], "allow_fallbacks": false}
}
```

最终照片流程26.288秒，模型接口20.047秒；图片832×1110，usage费用US$0.018。人工目视本人眉眼、鼻唇比上轮Qwen更接近，服装、茶席、手势与背景主要保留，头部角度有轻变。模型、输入方法及分辨率同时变化，不能认为是严格模型单变量对比。

四次Seedream请求的失败也保留：完整照片参考Flash返回后被旧接入层误拒；Pro同样误拒且原图未保存；2K去原面孔方案在37秒预算内超时；最终1K方案完成。已返回usage合计US$0.129，超时请求未返回usage，仍应以供应商账单核对。没有新增第五次调用。

## 更专门的接口

阿里视觉智能开放平台 `MergeImageFace` 面向影楼试妆、试衣、试拍。需先 `AddFaceImageTemplate`，再用模板ID和本人图做融合，需要独立服务开通与AccessKey；DashScope凭据不能直接替代。本轮未开通或调用。若未来需要大批模板身份一致性验收，可与生成式多图编辑作独立对照，不应先许诺它有100%保真能力。

来源：[人脸融合API](https://help.aliyun.com/en/viapi/developer-reference/api-image-and-face-fusion)。

## 追加Pro同条件对照

用户随后明确要求追加Pro一次。复用与成功Flash完全相同的预处理图片、提示词、1K、3:4和供应商，只更换model为`bytedance-seed/seedream-5-0-pro`。使用独立120秒上限获取完整图片，未改变正式流程配置。

Pro接口36.797秒，含保存与验证的本次调用37.454秒，输出832×1110，usage费用US$0.048；Flash接口20.047秒、同尺寸、US$0.018。Pro诊断未重新计算预处理、未执行照片检查，不能以37.454秒宣称完整业务40秒通过；API已超过正式35秒请求上限。

单张人工放大目视：Pro更接近模板头部倾斜，但没有看到本人细节明确优于Flash；Flash的眉形、眼形和鼻唇轮廓在这对成片里更接近原照。该判断不是量化身份评分，随机生成会影响结果，不能做模型普遍排名。目前保留Flash默认配置。记录：`output/seedream-pro-masked-20261022/result.json`，原始JPEG与验证后的PNG均已保存。
