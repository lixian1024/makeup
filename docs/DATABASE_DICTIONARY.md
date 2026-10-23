# 小美妆主｜CloudBase 数据库字段字典

更新时间：2026-08-17  
CloudBase 环境：`cloud1-4g75ul4l969bdf97`

## 1. 约定

- 数据库类型为 CloudBase 文档数据库。
- 用户身份统一来自云函数 `cloud.getWXContext().OPENID`。
- 客户端不直接写业务集合，统一通过云函数写入。
- `Date` 表示 CloudBase 服务端日期类型，由 `db.serverDate()` 写入。
- `_id` 为文档主键；未特别说明时由 CloudBase 自动生成。
- 标记为“规划”的字段尚未全部进入当前代码，不能作为现有接口保证。
- 用户照片、Base64、本地路径和原始468点数组禁止写入数据库。

## 2. 集合总览

| 集合 | 用途 | 当前读写入口 | 主键策略 |
| --- | --- | --- | --- |
| `users` | 用户基础信息及会员快照 | `appData.login` | `_id = openid` |
| `user_profiles` | 用户主动填写的个人档案 | `getProfile`、`updateProfile` | `_id = openid` |
| `analysis_records` | 面部结构分析和妆容评估历史 | `analyze`、`saveAnalysis`、历史查询 | 自动ID |
| `makeup_templates` | 妆容模板及运营配置 | `listTemplates` | 自动ID或业务模板ID |
| `memberships` | 会员权益及有效期 | `membership` | 自动ID |
| `payment_orders` | 微信支付订单 | `listOrders` | 自动ID |
| `user_consents` | 协议同意记录 | `recordConsent` | 自动ID |
| `makeover_tasks` | 妆效图与动态教程任务 | `makeover` | 自动ID |
| `usage_counters` | 用户月度分析额度原子计数 | `analyze`、`membership` | `_id = openid_YYYY-MM` |

## 3. `users`

用途：保存微信OPENID对应的基础用户记录。不保存手机号和头像。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 已实现 | 当前直接使用OPENID作为文档ID |
| `openid` | `String` | 是 | 已实现 | 微信小程序用户OPENID，仅由云函数取得 |
| `nickname` | `String` | 是 | 已实现 | 最长24字符；当前默认“微信用户” |
| `status` | `String` | 是 | 已实现 | 当前值为 `active`；规划支持 `disabled`、`deleted` |
| `membership` | `Object` | 是 | 已实现 | 用户表中的会员状态快照，不作为支付事实来源 |
| `membership.planCode` | `String` | 是 | 已实现 | 当前默认 `free`；会员规划值 `member_monthly` |
| `membership.status` | `String` | 是 | 已实现 | 当前默认 `free`；规划值见会员集合 |
| `membership.expiresAt` | `Date/null` | 否 | 已实现 | 当前默认 `null` |
| `lastLoginAt` | `Date` | 是 | 已实现 | 最近一次调用登录接口的时间 |
| `createdAt` | `Date` | 是 | 已实现 | 创建时间 |
| `updatedAt` | `Date` | 是 | 已实现 | 更新时间 |

禁止字段：`phone`、`phoneNumber`、`mobile`、`avatar`、`avatarUrl`。

示例：

```json
{
  "_id": "OPENID",
  "openid": "OPENID",
  "nickname": "微信用户",
  "status": "active",
  "membership": {
    "planCode": "free",
    "status": "free",
    "expiresAt": null
  },
  "lastLoginAt": "Date",
  "createdAt": "Date",
  "updatedAt": "Date"
}
```

## 4. `user_profiles`

用途：保存用户主动填写的档案。不得从照片推断这些字段。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 已实现 | 使用OPENID作为文档ID |
| `openid` | `String` | 是 | 已实现 | 所属用户 |
| `ageRange` | `String` | 否 | 已实现 | `18岁以下`、`18-24岁`、`25-29岁`、`30-34岁`、`35-39岁`、`40岁以上` |
| `heightCm` | `String/Number` | 否 | 已实现 | 当前接口原样保存；建议服务端统一为数值并限制80–230 |
| `weightKg` | `String/Number` | 否 | 已实现 | 当前接口原样保存；建议服务端统一为数值并限制20–300 |
| `skinType` | `String` | 否 | 已实现 | 干性、油性、混合偏干、混合偏油、中性、暂不确定 |
| `skinTone` | `String` | 否 | 已实现 | 冷调、暖调、中性调、暂不确定 |
| `sensitivity` | `String` | 否 | 已实现 | 不敏感、偶尔敏感、容易敏感、暂不确定 |
| `preferences` | `Array<String>` | 否 | 已实现 | 美妆偏好，可多选 |
| `createdAt` | `Date` | 是 | 已实现 | 创建时间 |
| `updatedAt` | `Date` | 是 | 已实现 | 更新时间 |

## 5. `analysis_records`

用途：保存脱敏后的结构化分析结果，不保存照片和可还原人脸的数据。

### 5.1 公共字段

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 已实现 | CloudBase自动ID |
| `openid` | `String` | 是 | 已实现 | 所属用户 |
| `type` | `String` | 是 | 已实现 | `face_geometry` 或 `makeup_review` |
| `status` | `String` | 是 | 已实现 | 当前仅写入 `completed`；规划支持 `processing`、`failed` |
| `result` | `Object` | 是 | 已实现 | 分析结构化结果，结构随 `type` 变化 |
| `modelVersion` | `String` | 是 | 已实现 | 当前默认 `qwen3.6-plus`，最长40字符 |
| `createdAt` | `Date` | 是 | 已实现 | 创建时间 |
| `updatedAt` | `Date` | 是 | 已实现 | 更新时间 |
| `templateId` | `String` | 否 | 规划 | 妆效生成时所选模板ID |
| `tutorialSummary` | `Object` | 否 | 规划 | 十部位教程摘要和版本 |
| `generationTaskId` | `String` | 否 | 规划 | 妆效生成任务ID，不是照片ID |

禁止字段：`photo`、`photoUrl`、`fileID`、`fileId`、`image`、`imageBase64`、`base64`、`landmarks`、`faceMesh`、`localPath`。

注意：当前 `saveAnalysis` 的禁止字段过滤只检查 `result` 第一层。正式上线前应增加递归过滤和结果Schema校验。

### 5.2 `face_geometry` 的 `result`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `quality` | `Object` | 是 | 照片质量结果 |
| `quality.passed` | `Boolean` | 是 | 是否通过质量检查 |
| `quality.message` | `String` | 是 | 失败原因或“照片合格” |
| `geometryEngine` | `String` | 是 | 当前为 `mediapipe-face-mesh-0.10.21` |
| `faceShape` | `String` | 是 | 脸型倾向，不是身份或医学判断 |
| `structureTags` | `Array<String>` | 是 | 结构标签 |
| `ratios` | `Array<Object>` | 是 | 9项比例 |
| `ratios[].name` | `String` | 是 | 比例名称 |
| `ratios[].value` | `String` | 是 | 比例数值或百分比文本 |
| `ratios[].hint` | `String` | 是 | 简短解释 |
| `faceType` | `String` | 否 | 风格脸型标签 |
| `socialLabel` | `String` | 否 | 传播型审美标签，不代表真实地域身份 |
| `summary` | `String` | 是 | 总结 |
| `shareCopy` | `String` | 否 | 分享文案 |
| `avoid` | `String` | 否 | 妆造避坑 |
| `keywords` | `Array<String>` | 否 | 风格关键词 |
| `features` | `Array<Object>` | 否 | 可见五官特征 |
| `features[].title` | `String` | 是 | 特征标题 |
| `features[].detail` | `String` | 是 | 可见依据和视觉影响 |
| `makeup` | `Object` | 否 | 妆造建议 |
| `makeup.theme` | `String` | 否 | 妆造主题 |
| `makeup.tips` | `Array<Object>` | 否 | 分部位建议 |
| `optimizations` | `Array<Object>` | 否 | 肤质色彩、彩妆光影、发型适配、风格避坑 |

9项比例固定名称：

1. 脸长宽比
2. 上庭占比
3. 中庭占比
4. 下庭占比
5. 眼间距比例
6. 平均眼宽
7. 鼻宽比例
8. 唇宽比例
9. 下颌颧宽比

### 5.3 `makeup_review` 的 `result`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `summary` | `String` | 是 | 整体妆容摘要，目标不超过80字 |
| `good` | `Array<Object>` | 是 | 画得好的地方，当前提示词要求3项 |
| `good[].area` | `String` | 是 | 部位 |
| `good[].title` | `String` | 是 | 优点标题 |
| `good[].detail` | `String` | 是 | 可见依据 |
| `improve` | `Array<Object>` | 是 | 可改进的地方，当前提示词要求3项 |
| `improve[].area` | `String` | 是 | 部位 |
| `improve[].title` | `String` | 是 | 改进标题 |
| `improve[].detail` | `String` | 是 | 动作、落点和手法 |

## 6. `makeup_templates`

用途：保存运营方拥有版权或使用权的妆容模板。当前客户端在数据库为空时使用6条本地回退数据。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 集合字段 | 文档ID |
| `templateCode` | `String` | 建议 | 规划 | 稳定业务编码 |
| `name` | `String` | 是 | 客户端使用 | 中文模板名 |
| `en` | `String` | 否 | 客户端使用 | 英文短标题 |
| `category` | `String` | 是 | 客户端使用 | 日常、约会、职场、中式、上镜等 |
| `tags` | `Array<String>` | 否 | 客户端使用 | 模板标签 |
| `desc` | `String` | 否 | 客户端使用 | 模板简介 |
| `color` | `String` | 否 | 客户端使用 | 前端主题色编码 |
| `art` | `String` | 否 | 客户端使用 | 本地示意图样式编码 |
| `status` | `String` | 是 | 查询依赖 | `draft`、`published`、`archived` |
| `sortOrder` | `Number` | 是 | 查询依赖 | 升序排序值 |
| `accessLevel` | `String` | 建议 | 规划 | `free` 或 `member` |
| `coverFileID` | `String` | 否 | 规划 | 云存储模板封面文件ID |
| `effectFileID` | `String` | 否 | 规划 | 云存储效果示意图文件ID |
| `generationPrompt` | `Object` | 否 | 规划 | 妆效模型提示词和约束参数，仅服务端读取 |
| `tutorialConfig` | `Object` | 否 | 规划 | 十部位教程配置 |
| `assetCopyright` | `Object` | 否 | 规划 | 素材来源、授权类型和凭证编号 |
| `version` | `Number/String` | 否 | 规划 | 模板版本 |
| `createdAt` | `Date` | 否 | 规划 | 创建时间 |
| `updatedAt` | `Date` | 否 | 规划 | 更新时间 |

## 7. `memberships`

用途：保存由支付回调产生的会员事实记录。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 集合字段 | 自动ID |
| `openid` | `String` | 是 | 查询依赖 | 所属用户 |
| `planCode` | `String` | 是 | 已实现 | `member_monthly` |
| `status` | `String` | 是 | 已实现 | `active`、`expired`、`cancelled`、`refunded` |
| `startedAt` | `Date` | 是 | 规划 | 权益开始时间 |
| `expiresAt` | `Date` | 是 | 规划 | 权益到期时间 |
| `sourceOrderNo` | `String` | 是 | 已实现 | 来源订单号；会员记录ID为 `member_<orderNo>` |
| `createdAt` | `Date` | 是 | 查询依赖 | 创建时间 |
| `updatedAt` | `Date` | 否 | 规划 | 更新时间 |

## 8. `payment_orders`

用途：保存会员支付订单。客户端只读，金额和支付状态只能由可信服务端及微信支付回调修改。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 集合字段 | 自动ID |
| `openid` | `String` | 是 | 查询依赖 | 所属用户 |
| `requestId` | `String` | 是 | 已实现 | 当前用户内支付下单幂等键 |
| `orderNo` | `String` | 是 | 已实现 | 服务端生成的业务订单号，全局唯一 |
| `productName` | `String` | 是 | 页面使用 | 默认“小美妆主月度会员” |
| `planCode` | `String` | 是 | 规划 | `member_monthly` |
| `amountFen` | `Number` | 是 | 页面使用 | 实付金额，单位分；月会员当前应为5900 |
| `currency` | `String` | 是 | 规划 | `CNY` |
| `status` | `String` | 是 | 页面使用 | `created`、`paying`、`paid`、`closed`、`refunded`、`failed` |
| `wechatTransactionId` | `String` | 否 | 规划 | 微信支付交易号 |
| `paymentMethod` | `String` | 否 | 页面目标 | `wechat_pay` |
| `paidAt` | `Date` | 否 | 查询排序 | 支付成功时间 |
| `membershipStartedAt` | `Date` | 否 | 页面目标 | 会员开始时间 |
| `membershipExpiresAt` | `Date` | 否 | 页面目标 | 会员到期时间 |
| `createdAt` | `Date` | 是 | 规划 | 创建时间 |
| `updatedAt` | `Date` | 是 | 规划 | 更新时间 |

## 9. `usage_counters`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `_id` | `String` | 是 | `<openid>_<YYYY-MM>` |
| `openid` | `String` | 是 | 所属用户 |
| `month` | `String` | 是 | UTC自然月 |
| `planCode` | `String` | 是 | 扣减时的权益方案 |
| `used` | `Number` | 是 | 已接受分析次数 |
| `requestIds` | `Array<String>` | 是 | 防重复扣减，最多保留当月额度数量 |
| `lastAnalysisType` | `String` | 是 | 最近一次分析类型 |
| `createdAt/updatedAt` | `Date` | 是 | 审计时间 |

## 10. `user_consents`

用途：保存用户对服务条款、隐私政策或照片处理说明的同意记录。

| 字段 | 类型 | 必填 | 当前状态 | 说明 |
| --- | --- | --- | --- | --- |
| `_id` | `String` | 是 | 集合字段 | 自动ID |
| `openid` | `String` | 是 | 已实现 | 所属用户 |
| `version` | `String` | 是 | 已实现 | 协议版本，最长30字符 |
| `source` | `String` | 是 | 已实现 | 同意入口，最长30字符 |
| `createdAt` | `Date` | 是 | 已实现 | 同意时间 |
| `consentTypes` | `Array<String>` | 否 | 规划 | 可区分 `terms`、`privacy`、`photo_processing` |

## 11. `makeover_tasks`

用途：保存单图妆效任务、短期生成图引用和严格10部位教程；不保存输入照片或原始关键点。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `openid` | `String` | 是 | 所属用户 |
| `requestId` | `String` | 是 | 当前用户内的幂等请求ID |
| `templateId` | `String` | 是 | 已发布模板ID |
| `inputAnalysisId` | `String` | 是 | 最近合格结构分析记录ID |
| `status` | `String` | 是 | `processing`、`completed`、`failed`、`deleted` |
| `resultFileID` | `String` | 完成时 | 24小时短期生成图 |
| `expiresAt` | `Date` | 完成时 | 生成图清理时间 |
| `tutorial` | `Object` | 完成时 | 固定10部位完整教程 |
| `tutorialSummary` | `Object` | 完成时 | 标题、摘要和版本 |
| `imageModel` | `String` | 是 | 图像编辑模型版本 |
| `tutorialModel` | `String` | 是 | 教程模型版本 |
| `createdAt/updatedAt` | `Date` | 是 | 审计时间 |

## 12. 建议索引

| 集合 | 索引 | 类型 | 用途 |
| --- | --- | --- | --- |
| `users` | `_id` | 主键 | OPENID用户定位 |
| `analysis_records` | `openid + type + createdAt(desc)` | 复合 | 最近一次结构分析 |
| `analysis_records` | `openid + createdAt(desc)` | 复合 | 历史记录分页 |
| `makeup_templates` | `status + sortOrder(asc)` | 复合 | 已发布模板列表 |
| `memberships` | `openid + createdAt(desc)` | 复合 | 最新会员记录 |
| `payment_orders` | `openid + paidAt(desc)` | 复合 | 用户订单列表 |
| `payment_orders` | `orderNo` | 唯一 | 支付幂等和订单查询 |
| `user_consents` | `openid + createdAt(desc)` | 复合 | 用户同意记录审计 |
| `usage_counters` | `_id` | 主键 | 用户月度额度原子计数 |
| `payment_orders` | `openid + requestId` | 唯一复合 | 支付下单幂等 |
| `makeover_tasks` | `openid + requestId` | 唯一复合 | 防止重复生成 |
| `makeover_tasks` | `status + expiresAt(asc)` | 复合 | 清理到期生成图 |

## 13. 数据权限

- `users`、`user_profiles`、`analysis_records`、`memberships`、`payment_orders`、`user_consents`、`makeover_tasks`、`usage_counters`：禁止客户端直接读写，统一经云函数访问。
- `makeup_templates`：访客只读取 `status = published` 的公开字段；生成提示词、版权凭证等内部字段不应直接返回客户端。
- 所有用户数据查询必须附带云函数上下文OPENID条件。
- `getAnalysis` 必须在返回前校验记录的 `openid` 与调用者一致。

## 14. 数据生命周期

- 本地照片：保存在小程序本地持久文件中，由用户设备管理。
- 临时云照片：只用于单次分析，不进入数据库；分析结束应删除。
- 分析记录：保存结构化文字、比例和标签，不保存照片及原始关键点。
- 模板资产：运营方素材可长期保存在 `template-assets/`。
- 生成妆效图：默认保留24小时，定时任务删除文件后将任务标记为 `deleted`；教程结构化内容可随分析历史保留。
- 支付订单：按财务、审计及法律要求确定保存期限，不由用户侧直接删除。
