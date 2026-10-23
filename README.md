# 小美妆主 makeup

## 本地 API 配置

本机使用项目根目录 `.env`，变量说明见 `.env.example`。该文件已被 `.gitignore` 排除，位于小程序和云函数上传目录之外；不要复制进 `miniprogram/` 或 `cloudfunctions/`。本地使用支持 `--env-file` 和 `--env-file-if-exists` 的 Node.js；已核验本机25.5.0支持这两个参数。

`npm run admin` 自动读取存在的 `.env`。运行其他本地脚本时使用 `npm run with-env -- scripts/你的脚本.js`。`npm run config:check` 只检查配置是否齐全并显示接口与模型，不打印 Key、不调用付费模型。进程已有的同名环境变量优先于 `.env`。

云函数仍读取 CloudBase 中的环境变量，本地文件不会自动上传或覆盖它们。服务价格仍在后台「服务定价」管理；`.env` 的 `V3_PRICING_JSON` 仅作为无云端价格文档时的回退。当前图像模型在 `qwen-image.js` 中固定，增加 `MAKEOVER_IMAGE_MODEL` 不会切换模型。

## 微信登录、积分购买与分享（2026-10-21）

微信登录已改为微信手机号授权，复用现有 `appData` 和用户记录；手机号由服务端向微信兑换验证，完整号码不返回客户端。登录页取消昵称输入和服务范围确认，协议勾选与文字同行。全部页面补齐好友与朋友圈分享，私人页面只分享公开介绍。积分中心已接入用户提供的 `payments/` 支付集成源码，调用既有HTTP函数 `xmzz-jolg0y85-demo-scfweb`，服务端查验微信订单后幂等到账。默认10元／100积分，可服务端配置。线上购买开关已开启，真实手机号授权、收款和到账待用户真机测试。配置与验证步骤见 [接入说明](docs/WECHAT_LOGIN_PAYMENT_SHARE.md)。

## 主程序与模板报告接入（2026-10-18）

开发工具已接入120套实图预览、标准图库与未发布草稿导出；服务端新增Sunburst双图生成和基于实际效果的妆发教程。已获授权用虚构模特素材完成1次真实模型报告（Sunburst效果图＋5步Qwen教程）。待审核模板保持不可收费提交，尚未部署云端。使用说明、真实验证条件和边界见 [接入记录](docs/TEMPLATE_REPORT_INTEGRATION.md)。

```sh
npm run templates:build
npm test
npm run mp:check
```

## 本地模板运营后台（2026-10-18）

运行 `npm run admin`，打开 [本机模板库](http://127.0.0.1:8767/)。先按写真、妆容、发型浏览，点击卡片查看详情；在详情编辑基本资料并保存到文件。运行命令须在本目录执行，无需安装新依赖。

## 120 套批量生成当前状态（2026-10-18）

已按用户审核的定义，通过 OpenRouter / `openai/gpt-image-2.5-sunburst` 完成 **120 套待审核模板**：写真 60、妆容 30、发型 30。**360／360 张标准图齐备**（写真 240、妆容主图 30、发型三视图 90），另有 90 张同源妆容局部裁切和 120 张列表缩略图。

本轮新增 357 张、复用原样板 3 张，已返回费用合计 **US$20.797665**；充值后补齐的最后 40 张费用为 US$2.486580，先前 3 套样板及其私人试用费用另计。全部使用虚构成年模特主图；补充镜头仅引用本套生成主图，本批没有上传用户照片。原有 3 项本人实测记录保留。

曾因余额不足暂停，用户确认充值后从断点继续，已完成的 320 张未重复生成；3 份 HTTP 402 错误回执保存在 `attempt-history/`。当前无缺图、无进行中的请求，全部仍为待审核模板，未上架、未修改云端。

后台可按 P001／M001／H001 等定义编号搜索，卡片显示标准图实际数量。可搜索“需重点复核”查看 16 套观察项；民族服饰灵感仍需文化内容审核。120 张主图、90 张局部和全部套图联系表已目测；尚未完成所有原尺寸精细及用户审核，未作多人换人保真验收。

真实图片、逐张提示词、引用主图摘要、参数、费用与校验报告保存在 `output/template-production-120-20261018/`；报告为 `verification.json`。已核对 360 张 PNG 的尺寸与摘要、90 张局部裁切与主图像素一致、120 张缩略图，以及 120 条记录和只读快照一致性。本机后台提供查看与编辑，付费生成由本次已授权脚本执行。


## 代码文件

| 路径 | 内容 |
| --- | --- |
| `miniprogram/app.js`、`app.json`、`app.wxss` | 应用启动、10个页面路由和全局样式 |
| `miniprogram/pages/index/` | 首页：模特面部头图、分析入口、妆发写真入口、精选灵感 |
| `miniprogram/pages/templates/` | 灵感：分类、搜索、筛选和模板列表 |
| `miniprogram/pages/tasks/` | 任务中心：状态与类型筛选、历史任务 |
| `miniprogram/pages/mine/` | 我的：用户、积分和菜单 |
| `miniprogram/pages/flow/` | 任务选择、上传、检查、确认提交 |
| `miniprogram/pages/template/` | 模板详情与使用入口 |
| `miniprogram/pages/task/` | 执行进度、结果与报告 |
| `miniprogram/pages/center/` | 资料、积分、订单、收藏、反馈、分享及隐私设置等子页面 |
| `miniprogram/pages/auth/`、`pages/legal/` | 登录与协议 |
| `miniprogram/custom-tab-bar/` | 四个Tab的自定义导航 |
| `miniprogram/components/template-card/` | 模板卡片组件 |
| `miniprogram/services/` | 登录、旧登录云函数调用封装、V3业务服务 |
| `miniprogram/utils/` | 云环境配置、类型/状态/报告展示工具 |
| `miniprogram/data/catalog.js` | 明确标注为设计参考的本地模板 |
| `miniprogram/assets/organic/` | 新版图片与图标 |
| `miniprogram/assets/makeup-templates/bridal-soft-glow.webp` | 当前参考目录唯一使用的旧模板封面 |
| `cloudfunctions/beautyV3/` | V3任务、积分、模板、报告、资料与邀请等业务云函数 |
| `cloudfunctions/appData/` | 现有登录和会话依赖，保持原样复制以兼容用户记录 |
| `test/beauty-*.test.js` | 当前V3的34项回归测试 |
| `scripts/check-beauty-v3.js` | 语法、路由、素材、包大小及官方原生编译检查 |
| `project.config.json` | 直接导入本目录的微信工程配置 |
| `docs/CODE_MANIFEST.json` | 107个源文件的来源、SHA-256与是否原样复制记录 |

每个页面由同名 `.js`、`.json`、`.wxml`、`.wxss` 四份文件组成；组件及导航同样采用这四种文件。

## 运行

微信开发者工具导入 **makeup目录本身**。根配置已设置 `miniprogramRoot` 和 `cloudfunctionRoot`，沿用原AppID与云环境，不创建或部署任何云资源。

在本目录执行：

```sh
npm test
npm run mp:check
npm run mp:open
```

本地测试、编译不需要安装根目录依赖。后续部署云函数时，各自通过微信开发者工具安装对应 `package.json` 中的云端依赖。

真实登录依赖 `appData`，V3业务依赖 `beautyV3`。云服务未配置或未部署时可浏览参考模板，不能据此视为真实生成、支付或云端联调已完成。云环境和AppID配置在 `miniprogram/utils/config.js` 与根 `project.config.json`；线上密钥保留在云端环境变量，本地副本仅放项目根目录受忽略的 `.env`。具体云端准备沿用 `docs/BEAUTY_V3_IMPLEMENTATION.md`。

## 提取范围

没有复制公司网站、旧版分析/会员/历史/订单等独立页面、旧版分析与支付云函数、几何检测Python服务、无关素材、node_modules、临时日志、Git历史或缓存。新版订单和资料等功能使用 `pages/center/`，不依赖被排除的旧页面。

唯一保留的旧服务 `appData` 是当前登录代码的直接依赖，其内部旧业务分支本次未改写；V3客户端只经它调用 `login` 和 `session`，其他业务调用 `beautyV3`。

提取时只修改副本的页面注册表、工程导入配置及检查脚本路径，其他被复制的业务源码与素材保持一致。已存在的 `prototype_v4/` 是HTML设计参考（在原仓库名为 `prototype_new/`），与可在微信运行的 `miniprogram/` 分开。
