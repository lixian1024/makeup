# Online Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for native execution, or superpowers:subagent-driven-development only if the user selects that method. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 交付可部署的管理员登录、模板管理和服务定价接口，脱离本机微信开发者工具，并复用现有管理页面。

**Architecture:** 新增独立的 Node.js 线上入口，使用 CloudBase 服务端 SDK 访问现有业务集合和新增管理集合。登录采用服务端 scrypt 密码哈希、云端会话和同源 HttpOnly Cookie；模板变更、资料版本及审计结果使用数据库事务提交。原本机后台保留。

**Tech Stack:** Node.js 22，CommonJS，node:http，node:crypto，node:test，官方 @cloudbase/node-sdk，现有 HTML/CSS/JavaScript 页面。

**Spec:** `docs/superpowers/specs/2026-10-22-online-admin-design.md`，用户已确认。

## Global Constraints

- 单管理员账号密码登录；不开放自助注册、在线找回密码或多角色管理。
- 随机的 256 位会话令牌；云端只保存令牌摘要，会话最长 8 小时。
- 正式环境 Cookie：Secure、HttpOnly、SameSite=Strict、Path=/，不设置 Domain。
- 登录限速由共享云端存储执行，账号和来源地址每 15 分钟最多 5 次失败。
- 写请求必须校验管理员会话、准确 Origin、JSON Content-Type 和会话绑定 CSRF 值。
- 改价限制为 1—100000 正整数。不得从请求修改 prompt、referenceFileID、gallery 或身份字段。
- 版本校验、变更、后台资料和操作结果在同一个云端事务中提交。
- 线上接口不得执行 wechatide，不依赖可写本地 catalog 或本地同步目录。
- 测试不写生产数据；不发布线上服务，不配置线上管理员或域名。
- 私人原照、trials、个人测试附件、.env、生成回执和离线 catalog 快照均不进入部署包。
- 目录不是 Git 仓库；不执行 git init、不创建 worktree、不创建提交。每项通过测试后在本计划记录结果。

## Review Focus

1. 退出或过期时仍在途的列表、详情或保存请求，不得恢复旧会话的页面或提交能力；由 Task 5 的迟到响应测试覆盖。
2. 伪造 Host、Origin 或 X-Forwarded-For 不得绕过访问范围及登录限速；由 Task 2 和 Task 4 的请求头测试覆盖。
3. 两实例并发改价、事务已提交但响应丢失时，应只生效一次，重查不得重复加版本；由 Task 3 的共享仓库测试覆盖。
4. 缺少管理资料或云端暂不可用，不得回落到本地私人快照、演示数据或免登录模式；由 Task 1、Task 3、Task 4 的缺资料与故障测试覆盖。
5. 部署打包和迁移遇到混有私人试用的真实 catalog，必须只提取允许字段并保持原业务状态；由 Task 6 的污染输入和实际预览检查覆盖。

## 文件划分与接口约定

新代码放在 `admin/`，云端、登录、业务服务和 HTTP 层分别负责一种工作。根 `package.json` 仅增加运行、密码设置、迁移预览和打包命令，不改变 `npm run admin` 的本机工作方式。CloudBase SDK 使用独立的 `admin/package.json` 和锁文件；SDK 在启动时加载，测试通过依赖注入使用隔离仓库。

所有模块使用 CommonJS。数据库仓库公开以下异步协议：

```text
repo.get(collection, id) -> object | null
repo.list(collection, {offset=0, limit=100}) -> object[]
repo.transaction(async tx => result) -> result
tx.get(collection, id) -> object | null
tx.set(collection, id, data) -> void
tx.remove(collection, id) -> void
```

事务内仅使用按文档 ID 的方法，不使用 where、skip 或外部文件操作。CloudBase 数据库错误保留原始异常用于受控服务端定位，HTTP 响应统一转为不含凭据的 503；业务校验错误使用明确的 status。

### Task 1: 配置和 CloudBase 仓库边界

**Files:** Create `admin/config.js`, `admin/cloud-repository.js`, `admin/package.json`, `admin/package-lock.json`, `admin/.env.example`, `test/admin-cloud-repository.test.js`, `test/helpers/admin-memory-repository.js`.

**Interfaces:**
- Produces `readConfig(env) -> {mode, origin, host, port, envId, username, passwordHash, trustedProxyIPs, collections}`。
- Produces `createCloudRepository({app}) -> repo`，实现上述仓库协议；`createCloudApp(config)` 初始化 SDK，不调用本机工具。
- Produces `createMemoryRepository(seed) -> repo` 测试替身；多个业务服务实例共享同一仓库并串行处理测试事务，用于确定性验证。

- [x] 写失败测试：正式环境拒绝 HTTP origin、缺失环境 ID、缺失账号或密码哈希；开发模式仅接受 loopback origin；所有配置来自服务端，不接受请求覆盖。
- [x] 写失败测试：SDK 文档返回归一化为对象或 null；列表分页包含超过 100 条记录；SDK 不可用时 reject，绝不返回本地 catalog。
- [x] 运行 `node --test test/admin-cloud-repository.test.js`，确认因模块缺失而失败。
- [x] 实现配置和仓库适配器；用官方 SDK 的 `database().runTransaction` 包装事务，只在部署环境提供临时身份或服务端凭据配置。
- [x] 将官方 SDK 的实际安装版本固定到 `admin/package.json` 并生成锁文件；安装命令为 `npm --prefix admin install --save-exact @cloudbase/node-sdk`。不读取或打印现有秘密。
- [x] 再运行该测试文件，要求全部通过，记录 SDK 实际版本。

### Task 2: 管理员密码与共享会话

**Files:** Create `admin/password.js`, `admin/auth-service.js`, `admin/set-password.js`, `test/admin-auth.test.js`.

**Interfaces:**
- Consumes Task 1 的 `repo` 和 `config.collections`。
- Produces `hashPassword(password) -> Promise<string>` 和 `verifyPassword(password, encodedHash) -> Promise<boolean>`。
- Produces `createAuthService({repo, config, now, randomBytes})`，公开 `login({username,password,address}) -> {token,session}`, `authenticate(token) -> session`, `logout(token,csrfToken) -> void`。
- session 对象仅暴露 `{username, expiresAt, csrfToken}`；服务端内部保存管理员配置指纹，密码配置变化使旧会话失效。

- [x] 写失败测试：正确密码可登录、错误及未知账号返回相同错误；五次失败后第六次被 429 拒绝，15 分钟后可再试；两个 auth 实例共享限速。
- [x] 写失败测试：伪造、撤销、8 小时到期的会话均返回 401；数据库只含 token SHA256，没有明文 token 或密码；密码配置轮换使旧会话失效。
- [x] 运行 `node --test test/admin-auth.test.js` 确认失败。
- [x] 实现固定参数 scrypt：N=16384、r=8、p=1、随机 salt 16 字节、输出 64 字节；拒绝超长密码和格式异常哈希，使用 timingSafeEqual。明文密码限制 12—128 字符，用户名限定 3—64 个字母、数字和 `_.@-`，不提供默认值。
- [x] login 使用共享事务检查并预留尝试次数，再进行密码校验，失败保留计数；成功创建会话。会话 token 为 randomBytes(32)，数据库 ID 为其 SHA256；云端故障时拒绝登录。
- [x] 实现交互式密码设置工具：隐藏输入、二次确认、正常处理取消，仅将用户名和哈希写到指定的本地私有配置文件，文件权限 0600，不输出明文密码。不在本轮建立真实管理员账号。
- [x] 再运行 auth 测试，要求全部通过。

### Task 3: 云端模板与定价事务

**Files:** Create `admin/template-service.js`, `admin/pricing-service.js`, `admin/operations.js`, `admin/template-presenter.js`, `test/admin-cloud-services.test.js`.

**Interfaces:**
- Consumes `repo`、`config.collections`、现有 `validateChanges`（需在 Task 3 中从 `scripts/template-library-store.js` 导出而不改变本地行为）。
- Produces `createTemplateService({repo,app,config,now})`：`catalog()`, `get(id)`, `update(id,body,actor) -> {record}`, `check(operationId,actor) -> {record}`, `asset(id,index) -> {url}`。
- Produces `createPricingService({repo,config,now})`：`get()`, `update(body,actor) -> pricingResult`, `check(operationId,actor) -> pricingResult`。
- Produces `executeOperation({repo,collections,id,actor,fingerprint,apply}) -> result`；apply 仅在事务内读写业务和管理文档；操作文档保存完整的规范化请求指纹、结果及操作者。

- [x] 写失败测试：读取云端业务资料并合并管理定义；缺少管理文档时构造明确的基础记录，不读取本地文件；云端失败返回 503。
- [x] 写失败测试：同一版本在两个服务实例并发修改只能成功一次；相同 requestId 和参数重试只增加一次版本；相同编号不同参数返回 409。
- [x] 写失败测试：模拟事务已提交后响应丢失，重新建立服务再 check 仍返回原结果；check 永不调用 apply。
- [x] 写失败测试：非法积分、非法字段和缺少标准素材的上架请求不产生任何写入；改价不改 prompt、gallery 和 referenceFileID；notes 只写管理集合。
- [x] 写失败测试：私人附件路径、任意本地路径、任意 fileID 不能请求；asset 只从该模板 cloud cover/gallery 取值，错误 URL scheme 被拒绝。
- [x] 运行 `node --test test/admin-cloud-services.test.js` 确认失败。
- [x] 实现服务，使用 UUID requestId、现有 revision/expectedCloudVersion 协议及事务内版本检查。记录有限的变更字段、操作者和时间，不记录凭据或请求 Cookie。
- [x] template-presenter 保持现有列表/详情字段兼容；图片地址使用同源 `/api/templates/:id/assets/:index`，登录后才解析对应云端标准图 URL。远端业务字段作为名称、状态、积分和版本的唯一来源。
- [x] 再运行该文件及 `node --test test/admin-live-sync.test.js test/service-pricing.test.js`，新旧服务测试均须通过。

### Task 4: 线上 HTTP 入口和访问控制

**Files:** Create `admin/server.js`, `admin/http-handler.js`, `admin/http-security.js`, `test/admin-online-api.test.js`.

**Interfaces:**
- Consumes config、auth service、template service、pricing service。
- Produces `createOnlineHandler({config,auth,templates,pricing,publicDir}) -> async handler(req,res)`。
- `admin/server.js` 只装配依赖与启动，监听容器 `PORT`，生产绑定 0.0.0.0；本地验证配置绑定 loopback。
- `getClientAddress(req,trustedProxyIPs) -> string` 默认仅信任 socket.remoteAddress；只有明确配置的可信代理地址才解析转发链，从右向左跳过可信代理，拒绝不合法地址。不直接信任任意请求头。

- [x] 写失败测试：未登录不能读取 catalog、详情、定价、素材或离线快照；静态页面只含代码和登录结构，`.env`、回执和路径遍历均 404。
- [x] 写失败测试：登录 Cookie 属性符合正式环境要求；伪造 Host/Origin、非 JSON 和缺失/错误 CSRF 不产生业务写入；伪造转发地址不能绕过限速。
- [x] 写失败测试：会话退出后立即失效；云端故障仅返回通用 503，响应不含异常堆栈、密码哈希或 SDK 凭据；安全 header 和 no-store 覆盖错误响应。
- [x] 运行 `node --test test/admin-online-api.test.js` 确认失败。
- [x] 实现设计文档中的所有路由及 `/api/templates/:id/assets/:index`。登录请求同样检查 Origin；会话 Cookie 采用生产 `__Host-` 前缀及开发专用名称，不能在生产关闭 Secure。
- [x] 仅白名单提供页面代码。HTML 在线版移除 `template-library-data.js` 快照引用并加入非秘密运行模式配置；管理数据均从鉴权 API 读取。采用严格 CSP，素材路由仅重定向至 SDK 返回的 HTTPS URL。
- [x] 再运行 online API 测试，要求全部通过。

### Task 5: 登录页面和现有后台接入

**Files:** Create `admin/public/admin-auth.js`, `admin/public/admin-auth.css`, `test/admin-online-ui.test.js`; Modify `prototype_v4/template-library.js`，必要时在 HTML 增加线上模式占位元素，但保留本地/离线模式。

**Interfaces:**
- Produces `window.TemplateAdminAuth`：`bootstrap({onSessionLost}) -> Promise<session>`, `request(url,options) -> Promise<Response>`, `logout() -> Promise<void>`, `epoch() -> number`。
- 在线模式由服务端生成 `/admin-config.js` 声明，只含 authRequired 和 mode，绝不包含用户名、哈希、云端密钥或 token。
- 现有 api/load/saveEdit/runListAction 在在线模式通过 auth request 发送；会话代次用于拒绝旧请求结果。

- [x] 写失败测试：未登录只展示登录表单，登录成功恢复原 hash；退出清除模板、选中项、编辑对话框和待写状态；401 后禁止继续批量操作。
- [x] 写失败测试：退出后迟到的列表、详情、PATCH 响应不能恢复旧会话资料；重新登录不能接收前一会话的完成回调。
- [x] 写失败测试：写请求携带 CSRF，令牌不写 localStorage；密码提交后清空输入，不进入 toast/错误消息；本地文件快照模式保持原行为。
- [x] 运行 `node --test test/admin-online-ui.test.js` 确认失败。
- [x] 实现账号密码登录表单、登录中/失败/限速提示及页头管理员名与退出入口，沿用现有色彩和布局。线上不显示微信开发者工具确认文案。
- [x] 再运行 UI 测试及 `node --test test/template-library-ui.test.js`，全部通过。

### Task 6: 迁移预览和部署产物

**Files:** Create `admin/prepare-migration.js`, `admin/migrate.js`, `scripts/package-online-admin.js`, `admin/Dockerfile`, `admin/.dockerignore`, `docs/ONLINE_ADMIN.md`, `test/admin-package.test.js`; Modify 根 `package.json`。

**Interfaces:**
- `prepareMigration(catalog) -> {records, report}` 是纯函数，输出管理资料白名单及剔除统计，不写云端。
- `importMetadata({repo,records,apply=false}) -> report` 默认预览；apply 只新建不存在的管理文档，冲突明确列出，不修改 v3_templates 或 v3_settings。
- `packageOnlineAdmin({root,outDir}) -> manifest` 只复制明确文件清单；清单列出 SHA256，不拷贝整个工程。
- 根命令增加 `admin:online`、`admin:password`、`admin:migration:preview` 和 `admin:package`，原 `admin` 不变。

- [x] 写失败测试：在样例 catalog 中混入 trials、original、generationConfig 私人引用、材料截图和 .env 标记，预览与部署产物中均不得出现；缺少标准素材记录明确报错。
- [x] 写失败测试：默认预览零写入，重复导入不覆盖已有管理版本，不改任何模板状态、价格或生成提示词；打包输出没有离线 snapshot 和个人图片。
- [x] 运行 `node --test test/admin-package.test.js` 确认失败。
- [x] 实现迁移白名单，从标准定义和 generic batchReview 获取后台资料；不复制 assets/materials/trials/original/generationConfig。云端素材以现有业务文档中的 cover/gallery 为准。
- [x] 实现 Docker 产物：Node.js 22、非 root 用户、独立锁文件 `npm ci --omit=dev`、启动 `node server.js`；配置文件从服务端注入，不烘焙进镜像。
- [x] 文档明确运行命令、密码设置、集合与权限准备、临时身份/服务端凭据配置、迁移预览、部署、健康检查和撤回步骤，区分本地验证与真实云端联调。
- [x] 在真实 catalog 上仅运行迁移预览、打包和内容扫描，不执行 apply；确认报告为 120 个模板 ID、零私人附件和零生产写入。

### Task 7: 完整验证与交付

**Files:** Update 本计划、`docs/ONLINE_ADMIN.md`；生成 `output/online-admin-20261022/verification.json` 和浏览器截图。

**Interfaces:** Uses Tasks 1—6，不增加新生产能力。

- [x] 运行 `npm test`，确认新增与现有测试全部通过；运行 `npm run templates:check`，确认现有模板与快照未被改坏。
- [x] 检查线上依赖图没有 wechatide、execFile 或本地同步存储。扫描部署清单，确认不含 .env、trials、原照和 catalog 快照。
- [x] 启动仅本机访问的隔离验收服务，使用测试仓库和一次性测试账号；不连接现有云端环境，不在正式启动命令加入测试身份或内存模式。
- [x] 浏览器验证未登录、错误登录、成功登录、查看模板、改价、退出与受保护读取，保存登录页及已登录页截图。测试账号只存在隔离进程，结束后关闭该进程。
- [x] 进行一次整体代码审查，优先检查身份边界、跨实例并发、事务未知结果、代理头、私人数据和会话失效；修复发现的问题并只重跑相关及必要回归检查。
- [x] 记录通过数量和未执行的真实云端联调项。交付可部署包、配置样例、运行文档与截图；不得声称已经上线或已经完成真实云端管理员登录。

## 计划自审与执行方式

登录、会话、云端适配、模板与定价事务、页面会话失效、数据迁移及部署边界均有对应任务和验证。Task 1 的仓库协议由后续任务共同使用；所有 check 接口只读取事务记录，不再次提交。

建议在当前会话由主代理直接逐项执行：七项任务共享仓库、会话与版本协议，连续实现更容易保持接口一致，且避免每项重新载入整个工程。若用户选择子代理逐项执行，再按对应技能安排独立实现和审查。

计划状态：用户已批准并选择当前会话直接实现；七项任务已完成。2026-10-22 全量测试 340/340、120 套与 600 项引用校验、隔离浏览器验收、最终部署包 SHA256 检查及 Docker 镜像构建均通过。未部署生产、未创建真实管理员、未执行迁移 apply。真实 CloudBase 身份/权限/事务竞争、正式域名与代理仍须部署环境验收；SDK 剩余 4 条传递依赖告警详见 docs/ONLINE_ADMIN.md 与 output/online-admin-20261022/verification.json。
