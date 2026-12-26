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

2026-12-26 OB-AI-028 的离线弹幕回放与逐项验收见 [CURRENT](CURRENT.md) 和[弹幕实验](../../scripts/context-lab/DANMAKU.md)。OB-AI-027 只余自愿盲读。

2026-12-26 OB-AI-029 至 OB-AI-031 已完成[对象定位、试写和阅读排序的离线核验](plans/2026-12-26-reading-closure.md)。方法未达预设，研究结果与人工边界见 [CURRENT](CURRENT.md)。

2026-12-26 OB-MAINT-009 已核对更新回调、弹幕准备中状态、超时反例和 55 步本地总检，详见 [CURRENT](CURRENT.md)。

2026-12-26 OB-AI-034/035 的引文、事实摘录、反馈窗口修复已随 v0.65.2 发布。[当前记录](CURRENT.md)保留复现、升级与回读，[本版说明](../changelog/v0.65.2.md)列出漏判边界。

## 下一阶段建议（2026-12-26）

主线仍是电脑上的 Tampermonkey 用户脚本。优先级按数据风险、操作频率和现有证据排定。
继续保留原生右键和平台自己的操作边界，见 [ADR-0004](../decisions/0004-x-official-block-declined.md)。
本轮没有新增站点、改动选择器、接入外部检索或重启平板及线上服务。

1. **把精力放在弹幕和误伤上**。对象定位后仍有大量误判。下一轮区分字面支持、讽刺具体做法、借机羞辱和看不清用意。优先保护正常分歧，并保留“依据不足”。个人阅读目的单独比较，只调顺序，不惩罚作者。
2. **先留出维护空间**。继续用一份 userscript。扩充运行代码前，先找可验证等价的公共逻辑，保留平台边界和现有预算。
3. **逐站验证独立排队**。用户恢复验证后先确认实际运行的版本，再补有内容的入口，不能凭夹具改平台选择器。
4. **平板与服务器维持封存**。恢复时仍按 OB-TM-001 → OB-SYNC-001，先目标设备再双设备合并。

## 活动项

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

### OB-AI-032 — 反话在追问具体做法，还是拿人取乐

- status: in_progress
- priority: P1
- scope: 聚焦 029 选对对象仍误读的错误。保持同一条表面正向的发言，交叉改变称呼和事实，分别检验按字面肯定、借反话质疑做法、以反话羞辱当事人和材料不足。比较直接判断与四种语用解释，再单列选项顺序、遮盖和移错语境。只在电脑上用现有模型和人工合成材料。停用独立工具即可回到 031。
- non-goals: 不采集个人发言，不索取答卷、不登录、不改六平台脚本或公开附件。模型不读编题解释或身份键，不从“像反讽”直接推得“要处罚”。不把读者感受当成作者的心理事实。
- dependencies: none
- acceptance: required
  - [x] 编写新题前锁定问题、统计、顺序和否决条件。先用小型自编开发题验通，题库单独封存，交叉两侧必须保持同文可变、同境换对象。另做同一个人两件事的交叉题，检验原话是否不可少。
  - [ ] 对照原判断、等价换序、四种解释、遮盖和错配，区分实际批评误送、针对人找回、待定越界、成对正确、独立题和成本。按组估计差异，留存失败例和无答案的判断记录。
  - [ ] 使用页面或本机命令逐项复核每种解释、反例和顺序变化，处理新证据时不改变历史题和安装行为。
- evidence: `structure regression`　029 的 4B 在 157 次正确定位里仍判错 90 次。031 初排总体改善主要来自帖子。
- next: 按固定清单运行 2B、4B 各 4544 次去重请求。即使达标也只建议扩大离线验证，禁止将结果写入名单。
- updated: 2026-12-26
- supersedes: none

### OB-AI-033 — 把独立工具整理成可离线打开的一套体验

- status: in_progress
- priority: P1
- scope: 统一离线工具的入口，允许直接打开固定对照与分卷盲读。盲读文件独立，不带答案。为本机另备一个包含已有自拟工具入口的导航，不分发权重。只用固定合成数据，无远程依赖。回退可分别打开各页。
- non-goals: 不建站、不改域名和远端配置、不引入跟踪、不发布本机包或改动旧标签。实验包不安装用户脚本，不参与日常浏览。
- dependencies: OB-AI-032, OB-AI-036
- acceptance: required
  - [ ] 一条命令生成独立离线包。入口说明读法和限制，支持小屏与键盘，校验文件清单、断网打开、无外连和盲读分离。
  - [ ] 只交付无账号、无权重、无个人输入的公共包。验证前后内容与源文件一致。自拟模型入口、固定回放和安装版清楚区分。
- evidence: `structure regression`　现有五页分别通过断网或隔离页面检查，无统一的固定回放入口。范围见 [CURRENT](CURRENT.md)。
- next: 完成 032 和 036 后统一生成和核验。
- updated: 2026-12-26
- supersedes: none

### OB-AI-036 — 迟到的弹幕与缺失的背景

- status: in_progress
- priority: P1
- scope: 只用自编场景说明，比较按出现时间、用字重合和语义找回弹幕指向。保持句子不变，换掉能解释它的那一段，检查方法会不会把另一段硬凑成依据。独立回放可供核对。本机可另写短例。回退点为 8e0445f 的独立工具。
- non-goals: 不访问视频、字幕、浏览记录或站点，不把相邻弹幕当成事实或直接回复，不判断违规、不改变安装版与名单。
- dependencies: none
- acceptance: required
  - [x] 先用 029 的旧题约定拒答条件和验收，封存后另写新题。
  - [x] 无对应、缺段、能定位分开计数，核准替换前后都对的比例和失误。
  - [ ] 固定回放不含权重。自拟输入仅本机计算。核对换序、隐藏、恢复、改写和取消，无外连、无持久记录。
- evidence: `structure regression` 029 中独立题有 3 条没有唯一目标，三种相似度仍都给了一个位置。
- next: 复查错例，验收可换序与抽换的独立页面后纳入 033。
- updated: 2026-12-26
- supersedes: none

### OB-AI-037 — 本机试写反话

- status: in_progress
- priority: P1
- scope: 在 032 的固定回放之外，给一条自己编的表面称赞和两段事实，比较只看原句与分开读两种场景。能查看四种读法、顺序偏差与证据不够。使用 030 的隔离窗口及进程管理。关闭窗口即退回固定回放。
- non-goals: 本人主动填写的文字仅在本机即时使用。不接名单、不保存、不上传、不启动常驻服务，不修改 032 模型或问法。
- dependencies: OB-AI-032
- acceptance: required
  - [ ] 只读用户本次输入。核对固定提示和校准、失败不出结果、改写与取消、清空、键盘和窄屏。
  - [ ] 两款本机模型用合成材料核对真实计算、关闭窗口、在途取消和进程回收。
- evidence: `structure regression` 自拟输入的公共隔离机制见[试验台](../../scripts/context-lab/STUDIO.md)。
- next: 先验合成响应，等 032 封存后核对真实进程。
- updated: 2026-12-26
- supersedes: none

### OB-AI-038 — 先判断有没有足够的画面依据

- status: in_progress
- priority: P1
- scope: 036 语义定位只找对 8/72。复用 029 已冻结的语言模型定位问题，在 036 的同文与缺段反例上逐题换序，再用独立新题检查一次。仅做离线定位。回退独立页至 036 即可。
- non-goals: 不推断作者违规，不运行真实画面识别、抓取或服务，不改变用户脚本、线上模型或名单。
- dependencies: OB-AI-036
- acceptance: required
  - [x] 锁定旧定位问法、缺段对照和否决项。保留上轮成绩可见的限制，再封存新题，锁定后方可录制。
  - [ ] 核对两款本机模型、每个候选位置、换序不一和延迟，回放可复查命中、硬选与拒选。
- evidence: `structure regression` 036 已知结果与例子见[时间线](../../scripts/context-lab/TIMELINE.md)。
- next: 两批共 2016 个独立请求。运行后分别计分，和 036 的整句与单字对照。
- updated: 2026-12-26
- supersedes: none

### OB-REL-005 — v0.65.2 修复与独立语境实验包

- status: in_progress
- priority: P1
- scope: 对六平台共用脚本交付 OB-AI-034/035，核对 master、同名版本标签、Release、更新地址及 CI。另对 OB-AI-032/033 完成的固定合成实验独立验收，首发只读离线 ZIP，标明其独立源码提交和文件摘要。两部分可分开交付。回退脚本见版本条目，实验包不用安装。
- non-goals: 不补写已有旧版本，不覆盖标签、附件或发布说明。不同步专用浏览器，不访问逐站页面，不发布本机权重、命令或运行记录中的个人信息。
- dependencies: OB-AI-033
- acceptance: required
  - [x] 隔离升级和维护矩阵通过，脚本与发布说明、同名标签及两处下载内容一致，回写 CI 与限制。
  - [ ] 实验包由另行标明的已提交源码生成。列明来源，在无网络下核对页面，首次上传后回下载比对全部字节。
- evidence: `structure regression`　隔离环境首装和四条升级见 [CURRENT](CURRENT.md)。
- next: 脚本交付已核对。待 032 完成录制和评分、033 单独验收工具，再交付公开实验包。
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
