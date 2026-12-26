# OmniBlock 当前维护计划

更新时间：2026-12-26

本文件是 OmniBlock 唯一的活动计划：记录问题、范围、依赖、验收和下一步；当前事实放在
`CURRENT.md`，用户可见变化放在 README/版本 changelog，结束项移入历史索引。

## 使用契约

- 每项计划有稳定 `OB-*` ID；`status` 只能为 `proposed`、`approved`、`in_progress`、`verified`、`deferred`、`blocked` 或 `superseded`。
- `verified` 必须有可追溯证据，`blocked` 必须写原因和下一步；依赖引用本文件 ID 且不得成环。
- 接近 24 KiB 时先拆分职责并更新知识树，不能继续追加历史台账。

## 状态流转

```text
proposed → approved → in_progress → verified
                                ├→ blocked
                                ├→ deferred
                                └→ superseded
```

## 已关闭项

2026-09-11 收尾轮关闭了 11 个积压项（OB-EXT-001 superseded；OB-AI-001/OB-COVERAGE-001/
OB-RULE-001/OB-MAINT-001/OB-REL-001 deferred；OB-AI-002/OB-AI-004/OB-AI-013/OB-PERF-001
blocked；OB-WEIBO-003 verified）。范围、证据、残留与恢复动作见
[2026-09-11 计划收尾归档](plans/2026-09-11-plan-closure.md)；残留的 blocked/partial 事实
仍以 `CURRENT.md` 为准。

2026-10-27 将已 verified 的 OB-RULE-001、OB-REL-001、OB-CTX-001、OB-MAINT-002 移出活动正文；
同日第二批把随 v0.58.0~v0.61.0 落地的 OB-AI-015、OB-RULE-003、OB-AI-016、OB-UI-001 一并移出，
原文均见 [2026-10-27 计划收尾归档](plans/2026-10-27-plan-closure.md)；对应事实已回写 `CURRENT.md`
与版本 changelog。2026-10-28 更正：OB-UI-001/OB-AI-016（及归档中 OB-AI-015）evidence 里"本地候选交付
（未 push/tag/Release）"的表述已被同日统一发布取代——v0.60.0~v0.63.0 四个 tag/Release 与 raw 均已核验，
归档原文按只读规则不改写。2026-10-29 更正：OB-MAINT-004 scope 里「未入库临时脚本
_probe_features.cjs/_probe_diag*.cjs」的表述不准确——一次性探针 `_probe_diag4.cjs` 已被提交
`b3fdbb1` 连带入库（add -A + 白名单 reset 漏列），本轮已解除跟踪（本地保留）并以 `.gitignore`
根级锚定规则兜底；scope 原文按已验证项不改写，详见 `CURRENT.md` 同日条目。

2026-10-30 把已 verified 且事实已回写 CURRENT/版本 changelog 的 OB-RULE-004（v0.62.0）、
OB-UI-003（v0.63.0）与 OB-MAINT-004（测试层）移出活动正文，原文见
[2026-10-30 计划收尾归档](plans/2026-10-30-plan-closure.md)；同日立项 OB-STORE-001 与 OB-BRIDGE-001。

2026-11-18 把已 verified 且事实已回写 CURRENT/版本 changelog 的 OB-BRIDGE-001、OB-STORE-001、
OB-MAINT-003 移出活动正文，原文见 [2026-11-18 计划收尾归档](plans/2026-11-18-plan-closure.md)；
前两项随 v0.63.2 发布，OB-MAINT-003 为测试与文档治理项。

2026-11-23 把已 verified 且事实已回写 CURRENT/版本 changelog 的 OB-UI-004、OB-MAINT-005 移出活动正文，
原文见 [2026-11-23 计划收尾归档](plans/2026-11-23-plan-closure.md)；两项随 v0.64.0 发布，tag/Release/raw 已核验。

2026-12-26 本地候选 v0.64.1 的五项实现和离线验收移入
[计划收尾归档](plans/2026-12-26-plan-closure.md)。本地通过的范围与未验证项见 [CURRENT](CURRENT.md)。
同日 OB-MAINT-007 验证隔离重组与原稿字节一致，决定保持单一维护源，见 [CURRENT](CURRENT.md)。

2026-12-26 OB-REL-003 完成 v0.64.1 发布，远端分支、标签、Release、双 raw 与 GitHub Actions 核验见 [CURRENT](CURRENT.md)。

2026-12-26 OB-AI-018 至 OB-AI-026 离线验收与未达到目标的研究路线见[语境复核归档](plans/2026-12-26-context-closure.md)。

2026-12-26 OB-REL-004 完成 v0.65.0 及两份离线体验交付，标签、双 raw、附件校验和持续集成见 [CURRENT](CURRENT.md)。

2026-12-26 OB-MAINT-008 已核对分离订阅、脱敏与控制坞行为，合并重复路径。旧版双消息回放、合成对照、三路升级和本地总检见 [CURRENT](CURRENT.md)。OB-UI-006 的临时反馈与撤销为有意更改。

2026-12-26 OB-UI-006 已随 v0.65.1 公开交付。撤销、混合确认、旧版升级与发布核对见 [CURRENT](CURRENT.md) 和[版本条目](../changelog/v0.65.1.md)。

## 下一阶段建议（2026-12-26）

主线仍是电脑上的 Tampermonkey 用户脚本。优先级按数据风险、操作频率和现有证据排定。
继续保留原生右键和平台自己的操作边界，见 [ADR-0004](../decisions/0004-x-official-block-declined.md)。
本轮没有新增站点、改动选择器、接入外部检索或重启平板及线上服务。

1. **把精力放在弹幕和误伤上**。下一轮把“有害”“我不想看”和“依据不足”分开。重点补指向、引述、反驳和约定互动。用未见题和自愿盲读衡量改进。模型仍只供人复核。
2. **先留出维护空间**。继续用一份 userscript。扩充运行代码前，先找可验证等价的公共逻辑，保留平台边界和现有预算。
3. **逐站验证独立排队**。用户恢复验证后先确认实际运行的版本，再补有内容的入口，不能凭夹具改平台选择器。
4. **平板与服务器维持封存**。恢复时仍按 OB-TM-001 → OB-SYNC-001，先目标设备再双设备合并。

## 活动项

### OB-AI-027 — 区分个人偏好、伤害和看不懂语境

- status: in_progress
- priority: P1
- scope: 优先看弹幕中的指向、反驳、熟人语气和约定互动。把时间邻近和直接回复分开评估，禁止把前一句自动当作对话上文。用 [盲读协议](../../scripts/context-lab/BLIND.md) 区分有意隐藏、值得复核和依据不足。若有分歧则用来建立未见题，单独记录弹幕、回复、独立贴文。本轮先以此前 444 条合成弹幕为开发池，只在本机比较多假设自然语言推断和小型中文联合编码，另用未见的同文异境、劝阻与附和、短句三组弹幕检验。对照沿用 Qwen3.5-2B。回退点为 v0.65.1。
- non-goals: 不对外联系或招募，不收集账号、播放历史和真实发言，不上传答卷，不改变线上模型、默认规则或名单。
- dependencies: none
- acceptance: required
  - [ ] 仅在有自愿、明确同意的独立答卷时比较同卷共同题，记录题数、缺答、两问分歧和每类混淆。未提供就保留未验证，不用模型代替人。
  - [ ] 下一套新题先封存分组与对照。分开评估原句、可靠上文、错配上文、只看背景和完整输入，报告逐项误送、漏审、待定越界、时延与成对两端正确率。
  - [ ] 弹幕找回不提高或正常及待定误送增加则维持人工边界。保留同句异判失败例和两人意见相左的合成题型。
- evidence: `structure regression` [025](../../scripts/context-lab/REPRESENTATION.md) 普通弹幕 56 条，应复核仅找回 4/12，保守策略 0/12。当前无人类共识数据。
- next: [选型及新题](../../scripts/context-lab/DANMAKU.md)均已封存。独立录制四种方法，回读对照。取得自愿答卷时核题集、卷号、阅读独立性与用途，按两问分开看分歧。需要新语境来源时另行评审隐私和必要性。
- updated: 2026-12-26
- supersedes: none

### OB-AI-028 — 让人能亲手验证“是谁在说话”

- status: in_progress
- priority: P1
- scope: 用 027 冻结的新题和逐条录制，另建可离线打开的单页回放。先独立判断，再切换对象、原话，比较有无旁人弹幕和错配背景。分清个人是否想看和是否值得复核，默认不展示答案。不要求安装脚本、注册或密钥。
- non-goals: 不开发或部署宣传站，不上传答卷、私有语料或模型，不接入用户脚本，不修改已发布附件和平台。可独立弃用此页，回退仍用 v0.65.0 两份体验页。
- dependencies: OB-AI-027
- acceptance: required
  - [ ] 对照各类逐项录制，包含失败例，未知、漏审和误送不得隐藏。预览均为合成题，不能据此指认作者。
  - [ ] 自包含文件离线验证，逐条比对、触屏宽度、键盘、切换不泄题、无外发、无持久化，重建摘要一致。
- evidence: `blocked` 等待 027 的四路独立录制。真人答卷不属于本页依赖。
- next: 核对题组、数字和限制，单独交付本地回放及公开可复现源码。
- updated: 2026-12-26
- supersedes: none

### OB-AI-029 — 先找出弹幕在说谁，再看这么说合不合适

- status: in_progress
- priority: P1
- scope: 027 短句的应审、待定在句长上完全分离。为排除这条捷径，固定原话和背景两侧的类别分布，用同句三境、同境三句检验对象定位。对照不定位、模型定位后只读证据、已知对应片段的诊断、错配片段和独立自然短句。只用本机公开模型与人工合成文字。逐条留出记录可复算，研究单独停用即可回到 028。
- non-goals: 既有开发与终测不改题、不改权重、不作新留出。没有画面、真实关系或真人偏好，不从指向推断违规。不调用已配置的 provider，不联网拉取发言，不改产品、名单或发布标记。
- dependencies: none
- acceptance: required
  - [ ] 先封存方法和阈值，再取独立新题。对照输入不泄漏答案。每个交叉组同句、同背景都各含一条正常、需审、待定，检查长度、位置、句序与旧题重复。另设三类长度相同的单条题。
  - [ ] 复核定位与最终判断，报告定位错误、待定、正常误送、找回、组内全对、处理成本、配对差异与失败例。不把已知片段的上界或合成数据宣称为产品能力。
- evidence: `structure regression` 027 短句应审 18 条均至少 9 字，待定 18 条均至多 8 字。仅确立构造偏差，未证明模型使用该捷径。
- next: 固定方案与对照，先用合成反例验证评分器。无改善也封存失败结果，继续由人决定是否处理。
- updated: 2026-12-26
- supersedes: none

### OB-VERIFY-001 — 桌面实际页面补验

- status: deferred
- priority: P2
- scope: 用户恢复逐站验证后，先核日常安装版本与构建，再按功能区分浏览器、站点与脚本状态。
- non-goals: 不绕开专注辅助工具，不推断拦截原因，不沿用旧登录授权，不写真实名单或平台。
- dependencies: none
- acceptance: required
  - [ ] 复核 B站带作者列表或关注流、微博顶层虚拟占位、知乎有内容的条目，先排查贴吧和 X 浏览器连接。抖音与其余平台按受影响范围补验。
  - [ ] 逐项记录日期、脱敏页面形式、版本、登录状态、实际数量和阻断原因。验证撤销使用隔离存储。
- evidence: `blocked` 用户暂缓逐站验证。保留 2026-11-23 的实测范围和缺口，当前访问条件未测。
- next: 用户恢复站点验证时先测公开只读页。登录态另需当轮授权，不能把访问受限直接判为适配失效。
- updated: 2026-12-25
- supersedes: none

### OB-TM-001 — Tampermonkey 移动端适配、API 直连与账户级加密同步

- status: deferred
- priority: P1
- scope: 保持 `omniblock.user.js` 为桌面与平板的共同交付物；优化窄屏/触控设置、内容入口、审核浮层和输入控件；补齐无 hover 设备的控制坞展开、页面内容入口和弹幕入口触控路径；AI 只保留用户直接填写的 OpenAI-compatible API 地址、模型名和设备本地 API Key；在 userscript 内提供账户注册/登录、客户端加密同步和显式“立即同步（合并）”入口，复用独立同步服务协议。
- non-goals: 不继续建设或发布 MV3 安装路径；不保留 AI 主链路的 loopback 网关模式；不加入本地模型；不把 API Key、账户密码、访问令牌或同步口令放入普通设置、导出文件或云端文档；不自动同步、不执行平台举报/官方拉黑/关注/发帖；东京服务器的独立同步部署由 `OB-SYNC-001` 管理，本项不改 Vibeme/V2/KB 既有服务；不删除上一项留下的实验文件。
- dependencies: none
- acceptance: required
  - [x] userscript 的 AI 配置只显示 API 地址、模型名和“设置/更换本机 Key”，旧 gateway 配置不会再触发网关请求；Key 只写入独立 GM 存储，并且不出现在名单导出、提示词导出、同步 state、日志或请求正文。
  - [x] userscript 在普通 Tampermonkey 运行时可以使用 GM 跨源请求直接调用已配置 provider；无 Key、无效 URL、网络错误和 HTTP 错误均给出可理解的失败状态，且不把 Key 写入页面对象。
  - [x] 390px、768px 和触控夹具验证：入口不遮挡安全区，设置面板不横向溢出，AI 配置和同步表单可滚动/提交；面板紧凑按钮组与 AI 审核/反馈浮层按钮在 561px 以上触控宽度被组件级 min-height 压回 26–34px 的缺陷已修复（coarse-pointer 组件规则后置覆盖），product 6/6 通过；真实平板安装未观察到前只记 `blocked`。
  - [x] 无 hover 的 coarse pointer 触控路径：页面入口常驻可见、齿轮单次点按直接进入设置，不依赖 `pointerover`/`mouseover`；原“齿轮首触展开控制坞、二次点按进设置”的手势在触控端 dock 挂载即 `expanded`，已不再适用。
  - [x] userscript 同步客户端复用 `sync/sync-core.js` 的 envelope/CAS/逻辑时钟/墓碑协议；账户密码和同步口令只在按钮调用期间留在内存，token/device id/本地文档单独保存；409 与离线重试可恢复，远端密文可在第二设备解密并合并。
  - [x] 本地 mock、独立 Python 服务、AI/平台/通用回归和文档/隐私门禁通过；未执行平台写入。
  - [ ] 目标平板实际 Tampermonkey 安装、AI provider 和东京线上同步服务分别取得 `real-site verified`，无法取得时明确记录 `blocked`，不以本地夹具替代。
- evidence: `structure regression`：v0.57.1 userscript product 6/6（含 768px 审核浮层触控目标断言，旧行为 26/32px 上失败）；同步核心 7/7；Python 服务 5/5；通用 20/20、状态 9/9、B站 38/38、自动弹幕 7/7、评论管理器 3/3、作品级 3/3、性能 8/8、适配器 28/28、内容 AI 11/11、内容覆盖 6/6；页面/控制台错误为 0。维护总检本地项通过。
- evidence: `real-site verified`：2026-09-11 匿名隔离只读会话加载 v0.57.1 B站候选，脱敏页面形式 `bilibili.com/video/...`；控制坞、统一内容入口、评论/回复和只读 AI 内容均有现场结果，页面/控制台错误为 0，但触控操作未在真实平板执行。`blocked`：目标平板真实触控/provider 与双设备同步结果尚未完成，抖音匿名探针停在验证码中间页。独立同步服务的线上部署与互测由 `OB-SYNC-001` 追踪。
- next: 2026-09-12 用户决定平板线封存（不是终止），维护重心回到电脑：本地开发、发布与更新地址均已完成，仅剩平板实机触控/AI provider 验证未执行。重启条件、待办清单与恢复动作见 [平板线封存记录](plans/2026-09-12-tablet-track-sealed.md)；重启前本项不再占用维护轮次。
- updated: 2026-09-12
- supersedes: OB-EXT-001

### OB-SYNC-001 — 东京独立同步服务上线与双设备互测

- status: deferred
- priority: P1
- scope: 在东京服务器建立独立 `omniblock-sync` 运行目录、独立 SQLite 数据库和独立 systemd 服务；通过独立 HTTPS 隧道提供 userscript 所需的 `/healthz`、账户认证和 opaque-CAS 同步接口；使用同一账户与同步口令完成电脑、平板两端的显式合并验证。
- non-goals: 不修改 Vibeme/V2/KB 的数据库、代码、网关路由或现有隧道；不上传 API Key、浏览器登录态、运行日志或明文名单；不启用后台自动同步；当前服务器没有可用的固定域名时不伪称为稳定生产域名，临时隧道若发生重启需重新取得 endpoint，固定域名/命名隧道另行处理。
- dependencies: OB-TM-001
- acceptance: required
  - [x] 东京服务器只新增独立服务目录、独立数据库和独立服务单元，health 可从公网 HTTPS 访问；auth/CAS 等待真实账户流程。
  - [ ] 服务器端只看到账户认证元数据和客户端加密 envelope；远端读回不得出现人工合成明文、API Key 或同步口令。
  - [ ] 电脑与平板使用同一账户、同一同步口令，分别点击“立即同步（合并）”后，名单/可同步设置/提示词/反馈能够确定性合并，删除墓碑不复活。
  - [ ] 线上健康、密文读回、冲突重试和双设备结果记录为 `real-site verified`；网络/设备/登录条件阻断时如实记为 `blocked`。
- evidence: `structure regression`：本地 sync-core 7/7、Python 服务 5/5；`real-site verified`：2026-09-11 独立服务 loopback 与 HTTPS Quick Tunnel health 返回 200，源码 SHA-256 一致；真实账户与双设备互测待本项完成。
- next: 双设备互测随平板线于 2026-09-12 封存。上次健康结果只反映 9 月 11 日现场。用户决定恢复且设备与权限具备后，按 [平板线封存记录](plans/2026-09-12-tablet-track-sealed.md) 先复核 endpoint 和健康，再做单设备注册与合并、电脑和平板互测，分项回填证据。
- updated: 2026-12-26
- supersedes: none

## 关闭规则

计划项只有在实现、验证、文档同步和交接事实全部完成后才可标记 `verified`。如果平台、登录、验证码、
导航竞态或扩展安装阻断了验证，保留 `blocked`，同时记录恢复动作；不要为了让计划看起来完整而降低证据等级。
