# 小美妆主线上管理后台

本版本提供单管理员账号密码登录、云端会话、模板上下架与积分、服务定价、版本校验及操作记录。线上服务直接使用官方 CloudBase Node SDK，不需要微信开发者工具。原本机后台 `npm run admin` 保留。

代码和本地隔离测试完成不等于已经上线。首次上线前需要配置 CloudBase 身份、管理集合权限、管理员凭据和正式来源地址；本轮不建立线上账号、不写生产数据。

## 运行与配置

需要 Node.js 22 或更高版本。源码根目录运行 `npm --prefix admin ci` 安装独立锁定的服务端依赖。

先在自己的交互式终端设置密码；输入不会显示，密码不会写入命令历史。不存在默认账号或密码：

```sh
npm run admin:password -- --username your-admin --file .env.admin
```

工具生成账号名与 scrypt 密码哈希，文件权限 0600，不覆盖已有文件。密码长度 12—128 字符，账号 3—64 字符（字母、数字及 _.@-）。配置文件中密码哈希须保持单引号，避免 `$` 被其他环境加载工具展开。修改密码使用新的配置文件，然后更新服务端配置并重新启动所有实例；旧配置签发的会话随之失效。生产环境不要同时运行不同版本的管理员密码配置。

参考 `admin/.env.example` 补齐配置：

| 配置 | 含义 |
| --- | --- |
| `NODE_ENV` | 正式环境为 production；本机验证才使用 development |
| `ADMIN_ORIGIN` | 准确的外部来源，如 https://admin.example.com，不带末尾斜杠或路径 |
| `ADMIN_CLOUDBASE_ENV` | 现有 CloudBase 环境 ID，必须明确配置 |
| `ADMIN_USERNAME` | 单管理员账号 |
| `ADMIN_PASSWORD_HASH` | 交互式工具生成的 scrypt 哈希，不使用明文密码 |
| `PORT` | 默认 8770，按云托管容器端口设置 |
| `ADMIN_TRUSTED_PROXY_IPS` | 默认空；仅在明确知道直接上游代理 IP 时填写，否则不信任客户端转发头 |

本机连接已授权云端时，配置 NODE_ENV=development、ADMIN_ORIGIN=http://127.0.0.1:8770，然后运行：

```sh
npm run admin:online
```

此命令读取 `.env.admin`；未配置时启动失败，不回退为免登录或内存模式。正式容器通过托管平台环境变量和密钥管理注入配置，启动 `node admin/server.js`，不需要携带 `.env`。

## CloudBase 身份与数据库

服务端 SDK 版本由 `admin/package-lock.json` 锁定。优先使用 CloudBase/SCF 运行环境的临时身份。独立服务器可使用 SDK 支持的服务端环境变量 `TENCENTCLOUD_SECRETID`、`TENCENTCLOUD_SECRETKEY` 及临时凭据的 `TENCENTCLOUD_SESSIONTOKEN`；凭据仅配置在服务端，不填写到浏览器。

提前创建以下集合，授予管理服务所需权限，客户端不允许访问新增管理集合：

- 复用 `v3_templates` 和 `v3_settings`，保留小程序现有权限和数据结构。
- 新建 `v3_admin_templates`、`v3_admin_sessions`、`v3_admin_operations`、`v3_admin_login_limits`，客户端读写均拒绝；后端使用受控服务身份访问。
- 会话和限速集合可按 `expiresAt` 配置定期清理。即使尚未清理，服务端也会拒绝过期会话；操作审计集合按运营要求保留。

会话最长 8 小时，退出即撤销。Cookie 为 HttpOnly、SameSite=Strict，生产额外使用 Secure 与 `__Host-` 前缀。共享账号与来源地址每 15 分钟最多 5 次失败；未配置可信代理时以直接连接地址限速，可能将同一代理后的登录请求归为一组。

## 管理资料迁移

先执行只读预览，不需要云端凭据，也不写云端：

```sh
npm run admin:migration:preview
```

预览保存在 `output/online-admin-20261022/metadata-preview.json`，只提取通用定义、步骤及批次审核备注。不包含 trials、原照、个人试用请求、原始生成配置或图片文件。部署包不自动包含迁移预览；后台标准图始终引用已有 `v3_templates` 的 cover/gallery。

审核预览、确认目标环境并准备好新增集合后，部署者可在源码根目录显式执行：

```sh
node --env-file=.env.admin admin/migrate.js --apply
```

导入只新建缺失的管理文档，已有记录跳过；逐条事务检查对应业务模板和素材是否存在。它不会修改业务模板的上架状态、积分、提示词或现有管理备注。无管理文档时仍可浏览与编辑基础云端模板，详细教程需迁移后显示。

## 打包与容器部署

```sh
npm run admin:package
```

输出 `output/online-admin-20261022/package/`，按明确白名单复制代码和页面，并生成含 SHA256 的 manifest.json。输出目录必须为空；需要重新打包时用 `node scripts/package-online-admin.js --out 新目录`。不复制整个项目，不复制 node_modules、catalog 快照、测试、原照或 .env。

在该输出目录构建：

```sh
docker build -f admin/Dockerfile -t makeup-admin:1 .
```

将镜像部署到 CloudBase 云托管，容器端口与 PORT 一致，注入上述配置。服务以非 root 用户运行；数据库和会话不依赖容器可写磁盘。将正式域名映射到同一服务并启用 HTTPS，ADMIN_ORIGIN 必须与实际访问域名一致，未经配置的 Host/Origin 会被拒绝。

当前前端和 API 同源部署。后续将页面拆到静态托管时，仍应通过同域网关转发 `/api/`，避免把会话 Cookie 改成跨站 Cookie。

`GET /healthz` 只返回存活状态，不检查数据库，也不显示账号、集合或凭据；请求 Host 按 ADMIN_ORIGIN 配置。平台探活需配置相同 Host。上线验收还要实际登录、读模板和检查云端权限，不能仅以健康检查成功判断可用。

## 修改与异常处理

模板和定价修改使用 UUID requestId、资料版本和业务版本。在同一事务中更新业务字段、管理资料与操作结果，冲突返回 409。相同请求编号和相同参数重试返回原结果，不重复生效；编号相同但参数不同会被拒绝。

云端响应不明确时显示“待确认”，保存原 operationId。检查接口只读原操作结果，不重新改价。暂时查不到结果不代表修改已经成功或已经失败，应先重新检查并刷新实际云端版本。云端不可用时暂停编辑，不切换为本地保存。

管理接口仅允许原白名单字段；不能从浏览器替换模板提示词、标准素材、身份或后台内部字段。所有写请求验证准确 Origin、CSRF 和 JSON 类型。操作记录可追溯账号、变更字段及完成结果，避免记录密码、Cookie 或云端凭据。

## 测试与撤回

```sh
node --test test/admin-*.test.js
npm test
npm run templates:check
```

自动化与浏览器验收使用 test/helpers 下的隔离仓库；正式入口不包含测试账号或内存模式。真实云端身份、权限、事务和域名联调须在部署环境单独验证。

2026-10-22 本地验收：全量 340 项测试通过；现有 120 套模板与 600 项素材引用校验一致。浏览器已验证未登录屏蔽、错误密码、登录、模板积分保存后刷新、服务定价保存、退出及退出后接口拒绝读取。验收服务未连接生产环境，测试账号与测试素材均不进入部署包。

交付部署目录为 `output/online-admin-20261022/package-verified/`。完整构建结果、SHA256 清单检查与尚待实际部署验证的项目记录在同级 `verification.json` 中。

依赖核查：官方 `@cloudbase/node-sdk@3.18.7` 固定引用旧 Axios，本项目通过 npm overrides 固定为同系列 `axios@0.34.0`，并用无网络适配器验证 GET/POST、JSON 与失败传递。此次 `npm audit` 仍报告 4 条传递告警（3 high、1 moderate），根因是 SDK 数据库实时监听模块引用的 `lodash.set` 和 `lodash.unset`；另外两条是父依赖汇总。后台仓库仅暴露 get/list/事务 set/remove，不调用 watch/realtime，也不接受客户端字段路径。未修改 SDK 内部代码或按 audit 的建议降级 SDK；这不是零漏洞保证。上线前应复核上游修复与实际云端环境，完整告警和核查记录保存在 `dependency-audit-final.json`。参考：[lodash.set 公告](https://github.com/advisories/GHSA-p6mc-m468-83gw)、[lodash.unset 公告](https://github.com/advisories/GHSA-xxjr-mmjv-4gpg)。

代码上线不自动迁移数据或改价格；撤回可将云托管切回上一镜像。迁移只新增后台定义，不改业务状态；需要撤回新增资料时先导出备份并逐项核对。修改管理员密码前后需让所有实例使用同一配置，防止旧实例仍接受旧会话。

官方依据：[服务端 SDK](https://cloud.tencent.com/document/product/876/47058)、[数据库事务](https://docs.cloudbase.net/database/transaction)、[云托管访问](https://docs.cloudbase.net/run/develop/access/client)。
