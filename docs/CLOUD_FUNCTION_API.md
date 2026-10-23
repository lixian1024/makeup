# 小美妆主｜CloudBase 云函数 API 文档

更新时间：2026-08-16  
环境：`cloud1-4g75ul4l969bdf97`

## 1. 总览

| 云函数 | 类型 | 调用方 | 作用 |
| --- | --- | --- | --- |
| `appData` | CloudBase Event Function | 小程序 `services/cloud.js` | 用户、档案、历史、模板、会员、订单和协议数据 |
| `analyze` | CloudBase Event Function | 小程序分析进度页 | 读取临时图片、调用Qwen视觉模型、保存分析记录并删除临时文件 |

两个函数都通过 `wx.cloud.callFunction` 调用，不是公开HTTP API。

## 2. 通用调用约定

小程序封装：

```js
const cloudService = require("../../services/cloud");

cloudService.call("listHistory", { limit: 20, offset: 0 })
  .then((data) => console.log(data))
  .catch((error) => console.error(error.message));
```

`appData` 原始请求：

```js
wx.cloud.callFunction({
  name: "appData",
  config: { env: "cloud1-4g75ul4l969bdf97" },
  data: {
    action: "listHistory",
    limit: 20,
    offset: 0
  }
});
```

通用成功响应：

```json
{
  "ok": true,
  "data": {}
}
```

通用失败响应：

```json
{
  "ok": false,
  "error": "错误说明"
}
```

鉴权规则：

- 云函数从 `cloud.getWXContext().OPENID` 获取调用者身份。
- 客户端不得传入或覆盖OPENID。
- 无法取得OPENID时返回 `无法获取微信用户身份`。
- 用户私有数据必须按OPENID查询和校验。

## 3. `appData`

### 3.1 `login`

作用：创建或更新当前OPENID对应的用户记录。

请求：

```json
{
  "action": "login",
  "nickname": "微信用户"
}
```

参数：

| 参数 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `nickname` | `String` | 否 | 去除首尾空格，最多24字符；空值使用“微信用户” |

成功响应 `data`：

```json
{
  "user": {
    "_id": "OPENID",
    "openid": "OPENID",
    "nickname": "微信用户",
    "status": "active",
    "membership": {
      "planCode": "free",
      "status": "free",
      "expiresAt": null
    }
  }
}
```

副作用：写入或更新 `users`，更新 `lastLoginAt`、`updatedAt`。

#### `session`

根据云函数自动注入的 OPENID 恢复已有用户会话，不自动创建用户。成功响应为 `{ authenticated, user }`；只有已存在且状态为 `active` 的用户返回 `authenticated: true`。

### 3.2 `latestAnalysis`

作用：获取当前用户最近一次面部结构分析。

请求：

```json
{ "action": "latestAnalysis" }
```

成功响应 `data`：最新一条 `type = face_geometry` 的 `analysis_records` 文档；没有记录时为 `null`。

### 3.3 `listHistory`

作用：按创建时间倒序返回当前用户的分析历史。

请求：

```json
{
  "action": "listHistory",
  "limit": 20,
  "offset": 0
}
```

参数：

| 参数 | 类型 | 必填 | 默认值/限制 |
| --- | --- | --- | --- |
| `limit` | `Number` | 否 | 默认20，最小1，最大50 |
| `offset` | `Number` | 否 | 默认0，不能小于0 |

成功响应 `data`：

```json
{
  "items": [],
  "nextOffset": null
}
```

当前实现使用数据库索引排序与 `offset` 分页；数据量进一步增长后可升级为基于时间和文档ID的游标分页。

### 3.4 `getAnalysis`

作用：获取一条分析详情，并校验所有权。

请求：

```json
{
  "action": "getAnalysis",
  "id": "analysis-document-id"
}
```

| 参数 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `id` | `String` | 是 | 最多64字符 |

成功响应：`data` 为完整分析记录。  
失败：记录不存在或OPENID不匹配时返回 `记录不存在或无权访问`。

### 3.5 `saveAnalysis`

作用：保存客户端或其他可信流程产生的结构化分析结果。

请求：

```json
{
  "action": "saveAnalysis",
  "type": "face_geometry",
  "result": {},
  "modelVersion": "qwen3.6-plus"
}
```

参数：

| 参数 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `type` | `String` | 是 | `makeup_review`，其他值统一按 `face_geometry` 处理 |
| `result` | `Object` | 是 | 递归过滤禁止图片字段并执行结果 Schema 校验 |
| `modelVersion` | `String` | 否 | 最多40字符，默认 `qwen3.6-plus` |

成功响应 `data`：

```json
{ "id": "new-document-id" }
```

安全限制：递归删除 `photo`、`photoUrl`、`fileID`、`fileId`、`image`、`imageBase64`、`base64`、`landmarks`、`faceMesh`、`localPath`，并按分析类型执行 Schema、字段长度、数组数量和 100KB 总大小限制。

### 3.6 `listTemplates`

作用：获取已发布妆容模板。

请求：

```json
{ "action": "listTemplates" }
```

成功响应 `data`：

```json
{
  "items": [
    {
      "_id": "template-id",
      "name": "江南水光淡颜妆",
      "category": "日常",
      "tags": ["清透", "低饱和"],
      "status": "published",
      "sortOrder": 10
    }
  ]
}
```

查询规则：只返回 `status = published`，按 `sortOrder` 数值升序。当前实现最多读取100条。

接口只返回公开字段白名单，不返回 `generationPrompt`、`tutorialConfig`、`assetCopyright` 等内部字段。

### 3.7 `getProfile`

作用：获取当前用户个人档案。

请求：

```json
{ "action": "getProfile" }
```

成功响应：档案文档或 `null`。

### 3.8 `updateProfile`

作用：创建或更新当前用户主动填写的个人档案。

请求：

```json
{
  "action": "updateProfile",
  "profile": {
    "ageRange": "25-29岁",
    "heightCm": "165",
    "weightKg": "50",
    "skinType": "混合偏干",
    "skinTone": "暖调",
    "sensitivity": "偶尔敏感",
    "preferences": ["日常通勤", "清透淡妆"]
  }
}
```

允许字段：`ageRange`、`heightCm`、`weightKg`、`skinType`、`skinTone`、`sensitivity`、`preferences`。其他字段不会写入。

成功响应：

```json
{ "ok": true, "data": { "saved": true } }
```

服务端校验枚举值、身高 80–230cm、体重 20–300kg，并限制偏好数量和文本长度。

#### `clearProfile`

删除当前 OPENID 对应的个人档案，成功返回 `{ cleared: true }`。

### 3.9 `listOrders`

作用：按支付时间倒序获取当前用户订单。

请求：

```json
{
  "action": "listOrders",
  "limit": 20,
  "offset": 0
}
```

分页规则与 `listHistory` 相同。成功响应为 `{ items, nextOffset }`。

订单状态覆盖 `created`、`paying`、`paid`、`closed`、`refunded`、`failed`，按创建时间倒序返回。

### 3.10 `membership`

作用：获取当前用户有效会员、服务端权益和当月分析额度。

请求：

```json
{ "action": "membership" }
```

成功响应示例：

```json
{
  "planCode": "free",
  "status": "free",
  "expiresAt": null,
  "entitlements": { "monthlyAnalysisLimit": 3, "analysisUsed": 1, "analysisRemaining": 2, "templateAccess": "free", "tutorialParts": 3 }
}
```

免费用户每月3次结构/妆容分析、基础模板、教程前3部分；会员每月30次、全部标准模板、完整10部分。到期会员自动降级为免费权益。

### 3.11 `createPaymentOrder` / `markPaymentStarted`

`createPaymentOrder` 只接受客户端幂等 `requestId`，服务端固定产品为59元/30天、金额5900分、币种CNY，并返回集成中心实际函数名、路径和微信支付下单字段。`markPaymentStarted` 仅允许当前用户把自己的 `created` 订单改为 `paying`。

小程序调用集成中心 HTTP 函数取得 `wx.requestPayment` 参数。前端成功回调不产生会员权益；必须等待服务端支付回调履约。

### 3.12 `recordConsent`

作用：记录当前用户同意的协议版本和入口。

请求：

```json
{
  "action": "recordConsent",
  "version": "2026-08-16",
  "source": "login"
}
```

| 参数 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `version` | `String` | 是 | 最多30字符 |
| `source` | `String` | 是 | 最多30字符 |

成功响应：

```json
{ "ok": true, "data": { "recorded": true } }
```

### 3.12 未知 action

响应：

```json
{ "ok": false, "error": "未知操作" }
```

## 4. `analyze`

### 4.1 作用

读取云存储中的单次临时照片，调用DashScope兼容接口的Qwen视觉模型，保存脱敏结构化结果，并删除临时文件。

### 4.2 环境变量

| 变量 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `DASHSCOPE_API_KEY` | 是 | 无 | DashScope API Key |
| `QWEN_API_KEY` | 否 | 无 | API Key兼容别名 |
| `QWEN_MODEL` | 否 | `qwen3.6-plus` | 模型名称；旧错误值 `qwen-plus-3.6` 会被纠正 |
| `DASHSCOPE_BASE_URL` | 否 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | OpenAI兼容接口地址 |
| `GEOMETRY_SERVICE_URL` | `face_geometry` 必填 | 无 | MediaPipe 468点服务HTTPS地址 |
| `GEOMETRY_SERVICE_TOKEN` | 建议 | 无 | 几何服务共享鉴权令牌 |

超时：180秒。

### 4.3 请求

```js
wx.cloud.callFunction({
  name: "analyze",
  config: { env: "cloud1-4g75ul4l969bdf97" },
  timeout: 180000,
  data: {
    fileID: "cloud://.../transient-analysis/xxx.jpg",
    mode: "face_geometry"
  }
});
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `fileID` | `String` | 是 | 临时云存储文件ID |
| `mode` | `String` | 否 | `makeup_review`；其他值按 `face_geometry` 处理 |

### 4.4 成功响应

```json
{
  "ok": true,
  "report": {}
}
```

副作用：

1. 从云存储下载 `fileID`。
2. 调用Qwen视觉模型。
3. 向 `analysis_records` 写入一条 `completed` 记录。
4. 在 `finally` 中调用 `cloud.deleteFile` 删除本次临时文件。

### 4.5 `face_geometry` 报告

主要字段：

```json
{
  "quality": { "passed": true, "message": "照片合格" },
  "geometryEngine": "vision-ratio-v1",
  "faceShape": "心形偏椭圆",
  "structureTags": ["轮廓柔和", "三庭均衡", "下颌轻收"],
  "ratios": [
    { "name": "脸长宽比", "value": "1.42", "hint": "纵向舒展" }
  ],
  "socialLabel": "江南清润系",
  "summary": "面部观感总结",
  "features": [],
  "makeup": { "theme": "妆造主题", "tips": [] },
  "optimizations": []
}
```

几何边界：照片质量、姿态和九项比例由独立 MediaPipe Face Mesh 468 点服务计算；云函数只保存比例和标签，不保存原始关键点。

### 4.6 `makeup_review` 报告

```json
{
  "summary": "整体妆容摘要",
  "good": [
    { "area": "底妆", "title": "优点", "detail": "可见依据" }
  ],
  "improve": [
    { "area": "眼妆", "title": "改进点", "detail": "具体动作、落点和手法" }
  ]
}
```

### 4.7 失败响应

| 条件 | `error` |
| --- | --- |
| 缺少 `fileID` | `请上传需要分析的照片。` |
| 未配置API Key | `云函数未配置 DASHSCOPE_API_KEY。` |
| 临时文件为空 | `读取云端照片失败，请重新上传。` |
| 文件超过10MB | `图片太大，请上传 10MB 以内的照片。` |
| 模型超过180秒 | `分析超过 180 秒，请换一张更清晰、更小的照片后重试。` |
| 模型返回非JSON | `美研视觉分析服务返回格式异常。` |
| 模型无可解析正文 | `美研视觉分析服务没有返回可解析的报告。` |
| 其他错误 | 原始错误信息或 `分析失败，请稍后重试。` |

### 4.8 临时文件清理风险

当前 API Key 校验、下载、模型调用和结果写入均位于同一 `try/finally` 清理作用域。函数只接受 `transient-analysis/` 目录下的文件ID，删除失败会记录不含文件内容的错误日志。仍建议增加定时兜底任务，删除超过约定时限的残留文件。

## 5. `makeover`

Event Function，接收 `transient-analysis/` 临时照片、已发布模板ID和客户端幂等ID。服务端按 `OPENID` 读取最近一次合格结构分析，调用 `qwen-image-edit-plus` 生成且只生成一张人物一致性妆效图，再由文本模型生成固定10部位教程。

请求字段：`fileID`、`templateId`、`requestId` 均必填。成功响应位于 `data`，包含 `taskId`、`status`、`resultFileID`、`resultUrl`、`expiresAt` 和 `tutorial`。教程每部分包含 `placement`、`direction`、`color`、`amount`、`action`、`reason`。

环境变量：复用 `DASHSCOPE_API_KEY`、`QWEN_MODEL`、`DASHSCOPE_BASE_URL`；图像端使用 `MAKEOVER_IMAGE_MODEL`（默认 `qwen-image-edit-plus`）和 `MAKEOVER_IMAGE_ENDPOINT`。超时300秒。

隐私与生命周期：输入照片在所有成功、失败和重复请求路径的 `finally` 中删除。生成图存入 `generated-makeovers/<openid>/<taskId>.jpg`，记录24小时有效期；需配置定时清理任务删除到期文件并将任务标记为 `deleted`。教程与任务状态保存于 `makeover_tasks`，不保存原始照片或关键点。

## 6. 错误处理约定

- 用户可修复错误应返回中文明确提示，不暴露密钥、请求体或底层堆栈。
- 云函数日志只记录任务状态、耗时、文件字节数和模型名，不记录图片Base64或完整分析正文。
- AI结果必须先执行JSON解析、Schema校验、字段长度限制和禁止字段递归过滤，再写入数据库。
- 支付、会员和订单写入不得复用通用客户端可调用的无权限校验接口。

## 7. 当前未实现API

以下接口属于产品规划，当前云函数代码尚未实现：

- `createAnalysisTask`：创建异步分析任务。
- `getAnalysisTask`：查询任务状态。
- `cancelMembership`：取消自动续费或会员服务。
- `deleteAccount`：注销账号并删除可删除的个人数据。

## 8. `paymentFulfillment`

集成中心生成的支付 HTTP 函数负责微信签名验证和回调解密；验证成功后，以服务端环境变量中的 `PAYMENT_FULFILLMENT_TOKEN` 调用本 Event Function。支持 `paid`、`refunded`、`closed`、`failed`，再次核对订单号、微信交易号、5900分金额和CNY币种，并在事务中幂等更新订单、会员事实及用户会员快照。任何小程序端参数或 `wx.requestPayment.success` 都不能直接开通会员。

## 9. 版本管理建议

- 云函数响应增加 `apiVersion`，例如 `2026-08-16`。
- 分析记录同时保存 `modelVersion`、`geometryEngine` 和结果Schema版本。
- 新增或删除响应字段时同步更新本文档和数据库字段字典。
- 对小程序已发布版本保持向后兼容，禁止直接改变既有字段类型。
