# 微信登录、积分购买与分享

## 当前接入状态（2026-10-21）

用户已创建微信小程序支付集成 `xmzz-jolg0y85`，并将云端代码下载到 `payments/`。已在控制台核对：

| 项目 | 已确认值 |
| --- | --- |
| 环境 | `cloud1-4g75ul4l969bdf97` |
| 集成函数 | `xmzz-jolg0y85-demo-scfweb` |
| 类型、运行时 | HTTP 云函数、Node.js 18.15 |
| 状态 | 正常 |
| 小程序 | `wxf4c28b525bc9c715`，与本项目一致 |
| 支付回调 | `https://xmzz-jolg0y85.integration-callback.tcloudbase.com/wechatpay/order` |
| 退款回调 | `https://xmzz-jolg0y85.integration-callback.tcloudbase.com/wechatpay/refund` |

原始下载代码备份在 `output/payment-integration-20261021/original/`，摘要保存在同级 `original-manifest.json`。用户已上传并部署支付ZIP；本轮经用户授权开启云端积分购买。商户密钥继续保留在云端，没有复制到客户端或本地配置文件。实际付款与到账仍待用户真机验收。

### 线上检查与启用记录

- 既有HTTP函数状态正常，Node.js18.15、端口9000、256MiB、900秒配置保留，代码目录含 `v3-points`。
- 初次 `POST /v3-points/settings` 返回200、`ok:true`、销售关闭；设置 `V3_PAYMENT_ENABLED=true` 后，最终复查返回200、`paymentEnabled:true`，积分包 `p100` 为100积分／1000分人民币（10元）。
- 新建原本缺失的 `v3_payment_transactions`，设为ADMINONLY；钱包、订单、流水和用户集合已核对为ADMINONLY。`v3_settings` 原为PRIVATE，已收紧为ADMINONLY，防止客户端写入服务端积分价格。
- 可视化环境变量编辑表单中的PEM换行被压平，原格式无法解析。已在同一函数中将原有私钥和微信公钥转换为转义换行格式，保持密钥内容不变；Node crypto解析检查通过，原商户变量均保留。未导出密钥文件。
- `POST /v3-points/getOrder` 在没有微信身份的控制台请求下返回 `ok:false` 和来源不可验证提示，未创建订单。
- 控制台日志面板报告 `SearchClsLog / TopicNotExist`，但HTTP测试响应正常；本轮没有更改日志资源。
- 未进行真实下单、付款、退款或余额修改。新集合为空，到账事务和真实微信网关身份仍须真机验收。

证据截图在 `output/payment-integration-20261021/payment-enabled.png`、`transaction-permissions.png` 和 `settings-permissions.png`。

## 微信登录复用

继续使用 `services/auth.js → services/cloud.js → appData.login/session`，改为微信手机号授权登录。登录页移除昵称输入和服务范围选择，勾选框与协议链接保持一行；按钮通过 `getPhoneNumber` 获取一次性code，服务端经 `cloud.openapi({convertCase:false}).phonenumber.getPhoneNumber({code,openid})` 兑换验证。`OPENID/APPID` 来自微信上下文，不能用客户端手机号、昵称或验证标记创建登录态；手机号结果必须属于当前AppID。

沿用 `users/{OPENID}` 和现有账户，保留钱包和订单，不按手机号自动合并不同微信账号。默认昵称改为“小美”；未标记自定义的旧 `hello`、`微信用户` 和空昵称归入默认昵称，其他原有昵称保留。用户在“我的→个人资料”修改昵称后，会同时更新 `users.nickname` 与 `v3_profiles.nickname`，并保存 `nicknameCustomized:true`；以后手机号登录不会覆盖该昵称。昵称长度为1至24个字符，账户页与本地会话同步，并阻止旧账户请求覆盖刚保存的新昵称。

昵称更新已部署appData与beautyV3，线上确认当前账户、资料、会话与本地缓存均显示“小美”，空昵称被拒绝，原手机号字段与验证标记保留。243项本地测试与原生编译通过，预览码和检查记录在 `output/nickname-20261021/`。

完整手机号已保存于服务端 `users.phoneNumber`，同时保存 `phoneCountryCode`、`phoneVerified`、`phoneVerifiedAt` 和 `phoneMasked`。2026-10-21只读核查匹配的hello账户，确认已验证且存在phoneNumber字段；查询投影没有读取完整号码或用户标识。登录与会话响应只返回白名单字段及掩码。`appData/config.json` 声明 `phonenumber.getPhoneNumber` 云调用权限，无需客户端AppSecret。

只有 `status:active` 且 `phoneVerified:true` 的会话可恢复。旧用户首次进入需补充手机号授权；拒绝授权仍可浏览公开页面。退出的guestMode与会话revision保护保留。业务服务要求手机号已验证；新购买也要求验证，但既有订单仍可查询、关单或由付款回调独立核验到账。

服务端移除了必须先自填女性服务范围的任务门槛，新用户不必先建立性别资料才能检查照片或提交任务；没有资料时不推断性别。本轮未改动其他首页或报告界面。

2026-10-21用户已确认全部三项部署：appData完整部署、beautyV3/domain.js增量部署、xmzz支付函数v3-points/service.js增量部署，均返回success。

线上已验证appData：没有授权的昵称登录被拒绝、旧会话authenticated=false，无效测试code返回“手机号授权已失效”，确认新代码与微信兑换接口已接通。联动复查确认：未验证手机号的账户读取和购买入口均返回“请先通过微信手机号登录”；HTTP settings返回200、paymentEnabled=true，p100为10元／100积分，云端其他已配置积分包保留。使用不合法requestId的购买探针不会创建订单。未获取任何真实手机号；真实授权仍须用户在手机上完成。本地237项测试通过，登录页实机模拟器截图在 `output/phone-login-20261021/login-page.jpg`，最新预览码为同目录preview.png。

## 积分支付实现

充值提供 **10／20／50／100元** 四档，分别到账 **100／200／500／1000积分**。默认值保存在 `cloudfunctions/beautyV3/point-packs.json`，构建时同步到支付函数。当前线上规则在 `v3_settings/point-packs`，数据库文档优先于 `V3_POINT_PACKS_JSON` 和打包默认值：

```json
{"enabled":true,"packs":[{"id":"p100","name":"100积分","points":100,"amountFen":1000},{"id":"p200","name":"200积分","points":200,"amountFen":2000},{"id":"p500","name":"500积分","points":500,"amountFen":5000},{"id":"p1000","name":"1000积分","points":1000,"amountFen":10000}]}
```

用户只能提交积分包ID和请求标识；金额、积分数量、订单号和付款身份由服务端决定。订单保存价格及商户快照，后续改价不影响旧订单。

链路为：`积分中心 → wx.cloud.callHTTPFunction → /v3-points/purchase → 集成自带PayService → wx.requestPayment → 微信回调或 /v3-points/getOrder → 查询微信真实订单 → 钱包/流水/订单事务到账`。

客户端的 `purchase/getOrder/closeOrder` 已切到实际HTTP函数。普通任务、账户、订单列表仍使用现有 `beautyV3`；settings合并服务定价和HTTP积分购买配置，HTTP服务未部署时保守显示暂未开通。

`payments/v3-points/` 是集成适配层，复用原函数中的商户配置和签名服务，并与现有业务共用 `v3_orders/v3_wallets/v3_ledger`。它只接受微信网关注入的身份和可验证来源，不信任请求体中的openid、JWT解码结果或“运行在SCF”这个条件。注册赠分使用相同的记录ID和事务，不会因为切换HTTP支付重复赠送。

付款成功提示或回调正文都不直接加分；服务端重新查询微信，核对订单号、金额、币种、商户、AppID、付款用户及微信交易号后才到账。并发查单、重放回调只入账一次。回调等待持久化完成后才确认；查询暂未到SUCCESS或发生故障时让平台重试。真实SDK的JSON错误响应也已适配。

取消、断网或支付凭证过期时保留原请求，可查询、继续或经微信确认关闭。未曾调起收银台且下单响应丢失的本地请求可取消。预支付参数超过90分钟后先关闭旧订单，再允许新购。支付与关单并发时不覆盖已付款状态。

新集成只开放 `/v3-points/settings`、`purchase`、`getOrder`、`closeOrder` 及微信回调；原模板的通用下单、查询、退款、转账入口受保护，避免作为对外管理接口。旧 `xiaomeizhifu-evfghyl0-demo-scfweb` 函数未改动。退款仍按人工核实流程处理，当前不实现自动退款及积分回收。

## 部署与开关

1. 确认以下集合存在且客户端不能直接读写：`users`、`v3_wallets`、`v3_orders`、`v3_ledger`、`v3_settings`；新增交易防重集合 `v3_payment_transactions`，同样禁止客户端读写。
2. 在本地运行 `npm run payments:package`。代码包是 `output/payment-integration-20261021/xmzz-jolg0y85-demo-scfweb.zip`，ZIP根目录含入口、启动脚本和运行依赖。排除了本地环境文件、证书文件和编辑器配置。
3. 上传到当前环境的 **既有HTTP函数** `xmzz-jolg0y85-demo-scfweb`。保留云端商户环境变量、端口9000、256MiB及900秒配置。不要新建名为pay-common的函数。`payments/cloudbaserc.json` 已绑定实际环境与函数，不含覆盖商户环境变量的模板字段。
4. 云端该HTTP函数新增 `V3_PAYMENT_ENABLED=true` 才允许购买；缺失或false时关闭销售，已有订单仍可核验。不要把这个开关仅设置在beautyV3中。原有 `appId/merchantId/privateKey/apiV3Key` 等由集成中心继续托管，不用重新输入或导出。
5. 部署后先验证配置和微信身份，再由用户通过真机完成一笔10元测试，检查积分增加100、订单和流水一致，以及重复查询不再加分。模拟器不能完成实际收款验收。

未启用时可安全部署诊断；启用前需完成配置核对。若使用微信支付公钥模式，微信支付公钥ID和公钥必须配套；本地不持有这些凭证，是否齐全以集成中心和运行验证为准。

## 分享

全部10个页面显式注册好友和朋友圈分享。好友默认进首页，已发布模板可分享公开详情，待审核模板返回首页；邀请页复用已有邀请码。

### 积分购买入口（2026-10-21）

“我的”页只保留可用积分和“购买积分”入口，点击进入“积分明细”。该页面集中展示“我的积分”概览、四档充值和积分流水；购买直接在“积分明细”完成，个人菜单中不再重复提供积分中心入口。

三项积分横排展示；充值四档采用单选卡片，默认10元，底部共用一个“购买”按钮。重新进入时优先恢复未完成订单的档位，再保留已有选择。2026-10-21已回读确认线上四档金额与积分，模拟器核对正常；旧订单仍按创建时价格快照结算。

`miniprogram/services/point-purchase.js` 统一提供积分明细与订单页的支付确认和未支付订单恢复方法，沿用同一账号的本机订单标识；仅在服务端确认到账后刷新余额和流水，返回“我的”时重新读取可用余额。未改变云端价格、支付接口或邀请规则。本次验证使用模拟支付测试和真实只读配置、账户、流水查询，没有发起真实收款。

### 积分明细加载优化（2026-10-22）

原实现用全页 `loading` 等待账户、流水和配置全部返回；余额虽已到达，仍被遮罩隐藏。充值配置还串行请求 `beautyV3/settings` 和 HTTP `/v3-points/settings`，前一请求包含充值页不需要的服务定价与旧支付配置。

积分明细现先显示框架，余额、充值和流水分别展示加载状态与结果；刷新时保留已有内容。内部 `pointSettings` 直接读取当前实际收款的 HTTP 服务，省掉前置云函数请求；通用 `settings` 行为不变。价格每次仍从服务端实时读取，未缓存余额、支付结果或充值价格。

模拟器单次采样：优化前全页等待9234ms（余额1041ms已返回）；优化后框架立即显示，充值353ms、流水711ms、余额891ms就绪，整体893ms。样本受冷启动、热连接和网络波动影响，不能视为真机时延保证。原始测量摘要在 `output/points-performance-20261022/before.json` 和 `after.json`。本轮293项测试与原生编译通过，未发起真实支付或修改云函数。

卡片使用包内公开封面，避免默认截图带出余额、原照或私人报告。朋友圈不能更换页面路径，因此统一以 `sharePreview=1` 展示公开介绍；不带私人任务ID、不加载私人数据，也不初始化单页模式中依赖登录的云会话。开发者工具已检查scene 1154预览，真实发送仍需真机确认。

## 验证命令

```sh
npm test
npm --prefix payments test
npm run mp:check
npm run payments:package
```

`payments/v3-points/shared/` 由 `scripts/sync-payment-integration.js` 从beautyV3同步，避免支付与任务使用不同订单、钱包协议。打包时会重新同步。

参考：[CloudBase小程序支付指南](https://docs.cloudbase.net/integration/wechat-pay-miniprogram)、[HTTP云函数调用](https://docs.cloudbase.net/cloud-function/function-calls/)。

### 2026-10-22 其他页面加载检查

沿用积分明细的定位方式，排查首页、灵感列表/详情、任务列表/详情、我的、个人资料、订单、收藏、邀请、反馈、隐私、上传确认和登录页的请求依赖。

- 首页原先用 `Promise.all` 统一写入余额和最近任务，慢任务查询会推迟余额显示，任一失败还会丢弃另一项成功结果。现在分区更新、分区错误；同一次页面显示期间合并重叠刷新，离页后失效在途响应，返回重新查询余额。昵称使用 session revision 避免覆盖刚保存的新昵称。
- 个人资料、订单、收藏、邀请原先每次 `onShow` 都重新打开全屏 loading，导致返回页面时已有内容消失。现在首访显示加载态，同账号再次刷新保留内容并显示“正在更新…”。账号变化立即清空旧内容；旧请求不能覆盖新请求。个人资料编辑期间不接受旧的后台资料覆盖。
- 隐私和反馈为本地内容，`onLoad` 即可显示，无需等待数据请求；原有登录检查保留。
- 模板详情的收藏查询属于次要数据，失败不会再通过全页 error 遮住已加载的模板。
- 照片检查中的余额查询与图片上传/验证无依赖，现在并行执行，将顺序耗时相加改为重叠。通过检查后仍等待余额结果；创建任务和支付继续由服务端校验，不跳过检查或扣费确认。
- 积分页增加请求的账号归属守卫和切换账号时钱包/明细清空。
- 灵感列表已实现公开目录缓存/并发合并、先显示卡片再读收藏及保留已有卡片；任务列表/详情已保留内容、抑制重叠轮询并在页面隐藏时停止；“我的”仅查账户，登录/法律页面无额外首屏接口串行等待。因此这些路径未加入不必要的改动。

开发者工具实际只读观测：已登录首页一次刷新，余额 918ms 显示、最近任务 1016ms 更新、整体1018ms，无错误，精选4条；订单页已有5条记录，再次刷新464ms，期间 `loading=false, refreshing=true`，原订单持续显示。单次温热请求观测，网络/云函数冷启动会改变耗时；本次消除的是前端等待依赖及刷新空白，未承诺所有首次请求固定时延。

验证证据保存在 `output/page-performance-20261022/`：新增慢接口、失败、返回刷新、资料编辑和账号切换回归测试；完整测试及原生 WXML/WXSS 编译日志、界面截图和最新预览码。自动化未发起收费生成或实际支付，本次只修改小程序前端，无需云函数部署。
