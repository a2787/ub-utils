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

2026-09 至 11 月已关闭项按原验收结果追溯。
[9 月](plans/2026-09-11-plan-closure.md)、[10 月 27 日](plans/2026-10-27-plan-closure.md)、
[10 月 30 日](plans/2026-10-30-plan-closure.md)、[11 月 18 日](plans/2026-11-18-plan-closure.md)、
[11 月 23 日](plans/2026-11-23-plan-closure.md)。
0.58.0 至 0.61.0 归档中的本地候选后来均已公开交付。
更正 OB-MAINT-004 的未提交说明。临时探针曾在 `b3fdbb1` 中一并提交，之后解除跟踪，本机保留。现状以 [CURRENT](CURRENT.md) 为准。

2026-12-26 的本地修复和交付见 [0.64.1 计划](plans/2026-12-26-plan-closure.md)、[语境与盲读](plans/2026-12-26-context-closure.md)、[对象定位与阅读](plans/2026-12-26-reading-closure.md)。
[当前状态](CURRENT.md)保留 OB-MAINT-007 至 009 的单一源码、等价收束与异步测试结论，
OB-REL-003/004 与 OB-UI-006 的交付、OB-AI-028 的回放和 OB-AI-034/035 的引文修复。
[反话和复读](plans/2026-12-26-tone-closure.md)归档 OB-AI-032、039。[时间线与试写](plans/2026-12-26-timeline-closure.md)归档 036 至 038。[实验包](plans/2026-12-26-kit-closure.md)归档 OB-AI-033、OB-REL-005。真人盲读仍单列。

## 下一阶段建议（2026-12-26）

主线仍是电脑上的 Tampermonkey 用户脚本。优先级按数据风险、操作频率和现有证据排定。
继续保留原生右键和平台自己的操作边界，见 [ADR-0004](../decisions/0004-x-official-block-declined.md)。
本轮没有新增站点、改动选择器、接入外部检索或重启平板及线上服务。

1. **保留批评，先弄清发言指哪件事**。换人时有改善，换事时仍会读错。把分句出处和当事人表态的完整性放在第一位。分别验证场景缺失、换人物和换事件。阅读偏好只调顺序，重复程度不用于处罚。
2. **让读者先看一句再决定是否交给 AI**。用同一份 userscript，先复用等价逻辑，保留原预算和平台边界。
3. **整合离线试读**。接着做可自行输入一段话、标出两处依据并换掉关键事实的阅读工具。不能用相似度替代对意图的判断。
4. **逐站验证独立排队**。用户恢复验证后先确认实际运行的版本，再补有内容的入口，不能凭夹具改平台选择器。
5. **平板与服务器维持封存**。恢复时仍按 OB-TM-001 → OB-SYNC-001，先目标设备再双设备合并。

## 活动项

### OB-AI-044 — 把一段讨论留在本机读

- status: in_progress
- priority: P1
- scope: 在现有本机入口整合一次连续的阅读。手动输入若干短发言，保留原序、反驳和原话。挑中一句，用两段可见事实核对它可能在说谁、哪件事、拿掉一条事实时结论会不会改变。用本机固定模型辅助读法，显示自身局限和异议。不启动模型也能手动读、选句、试换事实与清除。回退可关闭窗口，用现有离线工具。
- non-goals: 不连接娱乐页、脚本名单、个人历史或外部服务。不读取剪贴板，不下载模型，不驻留、收集、遥测、自动折叠或给发言者打分。不推断人名或真实意图。机器判断仅对照，不作为处罚建议。
- dependencies: none
- acceptance: required
  - [ ] 可用自己的输入连续核对，发言和证据可分开改。固定回放、手动读和本机推理可分清，错配和未知不能包装为结论。输入只在当前页与必要的临时进程。编辑时旧结果立即失效。
  - [ ] 用合成讨论验同文换背景、同人两事、批评与嘲笑、缺证据和交换别人的原文。复算与既有方法一致，记录达不到预设的能力边界。验证桌面与窄屏、键盘、退出、取消、隔离、导入边界、空输入和异常。
- evidence: `structure regression`　[031](../../scripts/context-lab/READING.md) 和 [037](../../scripts/context-lab/PRAGMATICS.md) 可分别试写，换事组 4B 读对 36/72。
- next: 依据 041 的读法与缺失对照，先实现本机只读体验。未达标的计算只允许在读者主动要求对照时出现，保留人工选择。无模型的公开版只带人工合成例题和明确来源的固定回放。
- updated: 2026-12-26
- supersedes: none

### OB-MAINT-010 — 为单条复核复用已有 AI 操作

- status: in_progress
- priority: P1
- scope: 先统一重复的偏好按钮、规则同步、设置开关和请求状态处理。核对快照字段、规则更新、撤销与取消的原行为。保留一个 userscript。回退点为 OB-AI-040 交付版。
- non-goals: 不调整代码健康基线、权限、平台选择器、身份键、加密、远端配置、自动化和存储格式。
- dependencies: none
- acceptance: required
  - [ ] 隔离对照与现有设置、提示词、同步、状态和 AI 回归验证行为一致，说明净减少行数。
- evidence: `structure regression`　0.65.2 仅余十行。见[代码健康门禁](../../test/code-health.cjs)。
- next: 在 040 交付分支上复核隔离样机的等价改动，再运行完整矩阵。
- updated: 2026-12-26
- supersedes: none

### OB-AI-042 — 先在本机看一句，自己决定是否送审

- status: in_progress
- priority: P1
- scope: 从现有 AI 面板按片段查找已读条目。先显示原文和已有语境，主动选择单条复核后只发该条、已展示的关联上下文与必要的讨论规则。单条复核独立于整页分析。回退点为 OB-AI-040 交付版。
- non-goals: 不新增平台采集、权限、自动请求或第三方服务。不传查找词、身份、同批其他条目、反馈、用户规则或偏好，不把同楼和邻近当作直接回复。禁止直接处罚。
- dependencies: OB-MAINT-010
- acceptance: required
  - [ ] 合成夹具核对未启用 AI 也可本地查找，无请求、加载、预选和名单写入。处理同文、无上文、特殊字符、窄屏和键盘。
  - [ ] 选择后只按本次一条发给已配置服务。过期、关闭、撤销、失败与规则优先级有对照。无可信身份不提供全局操作。不改已有整页分析。
  - [ ] 隔离安装、升级、回退、发布与版本证据按既有矩阵。逐站补验仍单列。
- evidence: `structure regression`　[现有入口](../usage/AI-AND-SYNC.md)的手动分析覆盖当页多种内容，缺少按原句先核对的单条模式。
- next: 隔离样机 30 组已过。对照本机两模型后合入，再验安装、升级、回退和正式门禁。
- updated: 2026-12-26
- supersedes: none

### OB-AI-041 — 先找这句在说哪件事，再读态度

- status: in_progress
- priority: P1
- scope: 032 换事题两模型均无一组全对。将它作为排错材料。尝试以低成本中文相关性模型为每条发言寻找能解释它的事件，分别量出选段、读反话、材料缺失和选错时的影响。和现成的单字、BGE、直接读上下文比较。只读已公开或新编的离线合成材料。回退至 032。
- non-goals: 不采集视频、评论、私人试句或用户历史，不改线上模型、运行权限、已有封存和名单，不把看过的成绩重新称为独立验证。
- dependencies: none
- acceptance: required
  - [ ] 先用旧题验证可行性，另行固定方法、拒选和关键信息缺失的对照。为新题保留预设与独立审核。比较同一人的不同事件，单独说明选准和理解准确之间的差距。
  - [ ] 复算整组、漏掉取笑、错送批评、错配、无依据硬选和计时。可逐条重现失败。即使有收益也不自动隐藏。
- evidence: `structure regression`　[032](../../scripts/context-lab/PRAGMATICS.md) 换事 4B 正常读法命中 36/72，放错场景仍为 35/72。
- next: [事件对照](../../scripts/context-lab/EVENTS.md)已将定位、理解与证据不足分别设限。开发录制复算一致。新题与去重清单已封存，按层独立核对，不按分数删题或改阈值。
- updated: 2026-12-26
- supersedes: none

### OB-AI-043 — 分开示范弹幕与直接回复

- status: in_progress
- priority: P1
- scope: 040 两版对同一合成弹幕都把先前弹幕填成了直接父文。仅在整批都是弹幕且没有直接回复时使用相符的示例和归属问题。对照旧问法、失败候选和同一套证据校验。混合批次保持条目独立。回退至 040 纯校验候选。
- non-goals: 不扩大请求、采集、权限和用户字段，不检索、不自动处罚。不按例句、关键词或语言风格分类，不修改常规分析或模型配置。
- dependencies: none
- acceptance: required
  - [x] 先复现照抄回复关系的错误。纯评论双消息保持，混合批与无上文、纯弹幕、纯转述、劝阻、号召和短句有单独断言。相同输入和调用预算分开比较诊断题与新题。
  - [ ] 仅在独立题达到预设时采用专用问法。未过时记录失败并保留保守校验。任何结果只供人核对。
- evidence: `structure regression`　4B 旧版在八对合成弹幕上没有送审后一条，七对模型返回中出现了不存在的直接回复关系。见[维护状态](CURRENT.md)。
- next: 按 [CONTRACT](../../scripts/context-lab/CONTRACT.md) 预设已另编 16 对弹幕并锁定两人归属。本机四份录制完成后一并复算，过线也须复核指向与保留理由。
- updated: 2026-12-26
- supersedes: none

### OB-AI-040 — 保留表态的上下文，防止张冠李戴

- status: in_progress
- priority: P1
- scope: 在 0.65.2 合成审核中对照明确加入和拒绝、要求停止和否认曾要求停止。核对弹幕自身能否支持模型的独立表态。先做最小复现，再决定如何改进证据完整性。保留原话和另一种理解供人核查。回退点为 v0.65.2。
- non-goals: 不靠屏蔽词表推断意图，不按语气或长度处罚。不得扩大请求次数、外发字段、权限或身份范围，不动站点采集与标签。
- dependencies: none
- acceptance: required
  - [x] 旧版复现，独立列出应暂缓和应供人复核的合成对照，不能一律延后。校验引文、否定、截断、主动表态与纯反应，不预选、不写名单。
  - [ ] 如调整请求，保留旧双消息录制的核验方式。新旧同题本机核对，报告误送、漏审、暂缓与代价。无有效证据不扩大试用。若涉及交付，版本、升级和回退按原矩阵复验。
- evidence: `structure regression`　旧版六个反例与隔离候选的 44 组对照见 [CURRENT](CURRENT.md)，尚未更换正式脚本。
- next: 整体改写反而多报正常回复。隔离比较仅改校验和仅对含弹幕的批次补充指向，保留失败对照。逐一核对旧、新请求与本机回复。
- updated: 2026-12-26
- supersedes: none

### OB-AI-027 — 区分个人偏好、伤害和看不懂语境

- status: blocked
- priority: P1
- scope: 优先看弹幕中的指向、反驳、熟人语气和约定互动。把时间邻近和直接回复分开评估，禁止把前一句自动当作对话上文。用 [盲读协议](../../scripts/context-lab/BLIND.md) 区分有意隐藏、值得复核和依据不足。若有分歧则用来建立未见题，单独记录弹幕、回复、独立贴文。本轮先以此前 444 条合成弹幕为开发池，只在本机比较多假设自然语言推断和小型中文联合编码，另用未见的同文异境、劝阻与附和、短句三组弹幕检验。对照沿用 Qwen3.5-2B。回退点为 v0.65.1。
- non-goals: 不对外联系或招募，不收集账号、播放历史和真实发言，不上传答卷，不改变线上模型、默认规则或名单。
- dependencies: none
- acceptance: required
  - [ ] 仅在有自愿、明确同意的独立答卷时比较同卷共同题，记录题数、缺答、两问分歧和每类混淆。未提供就保留未验证，不用模型代替人。
  - [x] 下一套新题先封存分组与对照。分开评估原句、可靠上文、错配上文、只看背景和完整输入，报告逐项误送、漏审、待定越界、时延与成对两端正确率。
  - [x] 弹幕找回不提高或正常及待定误送增加则维持人工边界。保留同句异判失败例和两人意见相左的合成题型。
- evidence: `structure regression` [025](../../scripts/context-lab/REPRESENTATION.md) 普通弹幕 56 条，应复核仅找回 4/12，保守策略 0/12。当前无人类共识数据。
- evidence: `structure regression` [216 条弹幕](../../scripts/context-lab/DANMAKU.md)及逐项录制已回读。新增方法均未达到预设。直接回复见 025 分项，本轮弹幕只使用文字说明和邻近线索。
- evidence: `blocked` 未收到自愿盲读答卷。未联系真实读者，不估计真人共识或个人偏好。
- next: 如有自愿答卷，再核题集、卷号、阅读独立性与用途，分开统计两问。对象和句长另见[同句三境](../../scripts/context-lab/TARGET.md)。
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
