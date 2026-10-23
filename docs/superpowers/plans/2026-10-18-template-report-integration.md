# 模板与报告接入实施计划

> **For agentic workers:** 使用 executing-plans 在当前任务执行，按任务逐项测试。

**Goal:** 接通既有120套模板浏览与服务端照片＋模板生成报告链路。
**Architecture:** 复用原生页面和beautyV3任务引擎，导出本地预览/云端草稿；加入OpenRouter图片适配器，保留Qwen文字检查与报告。
**Tech Stack:** 微信原生、Node.js内置模块、CloudBase现有接口，无新增依赖。
**Spec:** docs/superpowers/specs/2026-10-18-template-report-integration.md

## Global Constraints
- 不部署、不发布、不付费、不传输真实照片；不读取凭据。
- 原项目非Git库；在隔离副本修改，基线校验与备份后回写，不创建提交。
- 120套保持待审核，不伪造已发布或模型成功；localhost仅开发工具可见。
- 复用本人上传图作原图对照；服务端密钥、换人提示词不进入客户端。

## Review Focus
- 私人试用照片不可混入模板导出和图片引用。
- 正式版本不出现本地预览或localhost请求。
- 缺图片凭据或模板参考时检查前拒绝，不先传照片或预占积分。
- 图片成功而教程失败不可产生孤立计费任务成功；失败返还应用积分。
- 合成端到端测试覆盖类型、模板版本、照片归属、成功与失败结算。

### Task 1：模板适配
**Files:** scripts/build-miniprogram-templates.js、miniprogram/data/generated-templates.js、miniprogram/services/beauty.js、模板详情/卡片、test/template-integration.test.js。
**Interfaces:** buildTemplates(records, {assetBase}) -> {preview, drafts, assets}；beauty.getTemplate(id) 统一预览与正式模板。
- [ ] 写导出测试：120套、60/30/30、仅标准主图、不含试用照片/创建提示词、云端保持draft。
- [ ] 运行失败测试；实现纯导出器和显式构建命令，不覆盖源资料库。
- [ ] 写服务测试：仅开发工具启用，正式版本只走既有云端模板；详情与列表一致。
- [ ] 观察失败、实现页面联接、运行通过。

### Task 2：图片供应商与报告
**Files:** cloudfunctions/beautyV3/openrouter-image.js、provider.js、domain.js、test/openrouter-provider.test.js。
**Interfaces:** createImageGenerator(cloud, env, transport).generate(task) -> Buffer；ready(task) -> boolean。复用task.template.prompt和referenceFileID。
- [ ] 写测试：双图顺序、使用换人提示词、PNG校验、非法返回、缺配置、教程观察实际结果；观察失败。
- [ ] 实现OpenRouter图片适配器、无自动重试、服务端准备检查及报告内容。
- [ ] 运行针对性测试与全套测试。

### Task 3：端到端与交付
**Files:** test/template-report-e2e.test.js、docs/TEMPLATE_REPORT_INTEGRATION.md。
- [ ] 运行真实页面→实际任务引擎→实际供应商适配器的合成闭环，覆盖三类模板和退款。
- [ ] 执行npm test、npm run mp:check和模板导出校验。
- [ ] 独立审查修改与隐私/发布边界；修复后重新验证。
- [ ] 备份与逐文件基线校验后回写原工程，并在原路径重新测试和编译。
