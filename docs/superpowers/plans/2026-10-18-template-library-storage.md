# Template Library Storage Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement task-by-task. Execution is inline in this session as authorized by the user's request to implement this phase.

**Goal:** 让已有模板从文件中真实读取，按类型查看完整内容并保存资料编辑。
**Architecture:** JSON 为本地资料主存储，登记现有素材路径；Node 本机服务提供读写接口，HTML/JS 提供列表与详情。文件直接打开时使用由同一 JSON 生成的只读快照。
**Tech Stack:** Node.js 标准库、原生 HTML/CSS/JavaScript、node:test。
**Spec:** `docs/superpowers/specs/2026-10-18-template-library-storage.md`

## Global Constraints
- 模板生成、批量生产、上线发布后置。
- 来源和原始数据保留，不把示例升级为正式模板。
- 云端数量未知，不读取凭据或部署新资源。
- 本地服务只绑定 127.0.0.1；素材只按登记白名单提供。

## Review Focus
- 同名模板不同来源保留为独立记录，筛选可解释。
- 原型无封面/教程时显示缺失，不替换成不匹配的图。
- 重启服务后读取保存值，修订号冲突拒绝覆盖。
- 不允许修改来源、发布状态或写入任意路径。
- HTTP 失败与只读离线快照有明确区别。

## Task 1: 盘点与持久资料
- [x] 添加 `test/template-library.test.js`，验证记录分类、持久写入、修订冲突和数据验证，先运行确认失败。
- [x] 创建 `scripts/template-library-store.js`，提供 `createStore({root,file,snapshotFile})`、`read()`、`get(id)`、`update(id,revision,changes)` 与 `selectRecords(records,filters)`。
- [x] 创建 `scripts/import-template-library.js`，从指定本地来源导入，首次生成 `data/template-library/catalog.json`；已存在时禁止覆盖。生成 `prototype_v4/template-library-data.js`。
- [x] 运行数据测试并检查全部登记图片存在。

## Task 2: 本机 API 与后台
- [x] 先测 `scripts/template-library-server.js` 的请求处理：列表/详情、保存、404、只读静态白名单、跨站 PATCH 拒绝。
- [x] 实现 `createHandler({root,store})` 与仅本机启动入口，增加 `npm run admin`。
- [x] 将当前后台 HTML 改为模板库，拆分 `prototype_v4/template-library.css`、`template-library.js`；旧版归档，旧测试改读归档文件。
- [x] 实测分类筛选、缺失说明、图片详情、编辑保存与刷新，以及直接打开文件的只读状态。

## Task 3: 验证与说明
- [x] 运行 `npm test` 与素材一致性检查。
- [x] 浏览器走完列表 → 详情 → 保存 → 刷新，再看不同类型和空搜索状态。
- [x] 编写 `docs/TEMPLATE_LIBRARY.md`，更新 README，记录真实盘点数量、存储位置、运行命令和云端未知范围。
- [x] 保存截图并提供实际使用步骤。

## 执行记录

- 本目录无 Git，直接在用户指定文件所在工作区实现；旧后台归档保存，未执行 Git 提交或远程部署。
- 资料主文件与只读快照已建立：40 条资料（38 设计参考、2 文生图候选），24 项独立素材；云端未核验。
- 独立审查发现保存期间取消／导航会话污染、PATCH 成功后 GET 失败保留旧修订，两项已各有失败复现和通过的回归测试。
- 浏览器通过本机 HTTP 验证三类列表、候选图片与提示词、空筛选、素材页、编辑备注后刷新。
- 内置浏览器阻止 file 协议观察；未绕过限制。只读分支通过无 API 请求、禁止编辑的自动化测试验证。
- 本机服务采用单进程、单人编辑；多人服务与云端同步留到后续阶段。
