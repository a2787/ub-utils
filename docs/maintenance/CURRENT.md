# OmniBlock 当前维护状态

更新时间：2026-12-26

## 当前版本

- 桌面 Tampermonkey 用户脚本工作区候选为 `0.65.0`，构建 `0.65.0-discussion`。本段记录公开交付前的验收基线。当前公开 [v0.64.1](https://github.com/a2787/ub-utils/releases/tag/v0.64.1)。
- 最近验证的源码快照：`436df7a8602c1d1f53f14f86b42c80786a0b304f`（已提交版本 v0.64.1）
- 当前候选源码 SHA-256：`4face652004046abf0155653da54e55f294130f55723c869a0949aba121efd5c`（UTF-8，CRLF 转 LF，保留末尾换行）
- [本版行为与回退](../changelog/v0.65.0.md) · [计划](PLAN.md) · [决策](../decisions/0005-context-review.md) · [语境实验](../../scripts/context-lab/README.md)

## 2026-12-26 v0.65.0 语境复核和独立实验

- `structure regression`　`node test/maintenance-check.cjs --local-only` 55 步通过，含 37 组本地回归。代码预算 23,497/23,500 行、CSS 117,146/120,000、空 catch 113/114。方法和未达标结果见[九项收尾](plans/2026-12-26-context-closure.md)。
- `structure regression`　单次、人工、不预选。评论回复、作品、弹幕邻近各自取证，未核实的作者立场不可借邻近弹幕补全。检查确认前背景、同文不同实例、缓存、拒绝和撤销。自动仅评论不再单独发送帖子与弹幕。
- `structure regression`　`test/ai-discussion.cjs` 35 组。新增无作品边界六组在旧行为失败，修复后通过。包括无范围不预选、拒绝不回流、重绘失效和纯复述。另验逐字证据、独立表态和相同普通规则复查后的待审更新。合成 `ai-fact-integration` 5 项，其中 8 条混合来源原全数送审，现仅 1 条符合，错误协议 0 条。生命周期 10 组和提示评测 5 项通过，均未使用个人资料。
- `structure regression`　`node scripts/context-lab/check.cjs` 77 项、`fit-test.py` 6 项通过。两种本机 4B 在独立题上均观察到差分法找回更多、错送增加，不接入自动判断。实验材料全为合成。自拟试句页使用独立的中文编码器和 464 条训练样本，浏览器复算 312 条留出输入的对应栏与 Python 记录一致。检查 320 至 1280 像素，无外部请求、页面错误或会话存储写入。单文件含模型，仅留本机。公共回放 140 组、560 格。四卷盲读 248 题，分开问讨论规范和个人偏好。两份合成回执在浏览器导出及本地统计通过，未招募真人。
- `structure regression`　用脚本实际双消息录制两套 4B 对 8 条合成回复的回答，回放含误送与延期，名单始终不写。出现理由和决定互相矛盾，已将另一种解读直接列出，限制见[实验记录](../../scripts/context-lab/README.md)。
- `structure regression`　隔离 Tampermonkey 5.5.1 运行 `tampermonkey-offline.cjs` 的 `--clean`、默认、`--legacy`。新装、0.64.1 和 0.64.0 升级、跨页撤销、快照及失败重试通过。0.64.0 本身首启有一次异常，新版及 0.64.1 首启无此异常。`userscript-upgrade.cjs` 两路均保持 5 个 GM 值，旧记录按归属分别允许和拒绝撤销。`degraded-storage.cjs` 15 项通过。隔离重组与原稿 1,268,242 字节一致。
- `structure regression`　两份独立实验副本分别以 LF、CRLF 运行 77 项均通过。语境卡不再显示空核查标签，普通事实卡仍显示引文。390 和 1280 像素下首屏可见另一解读，键盘返回正常。
- `structure regression`　`ai-screening.cjs` 的 AI-24 曾在切页后误用第 7 个请求的加载状态。延迟后页响应复现，改为首批检查同一请求体、429 → 200、5 条分析、3 条待审和一次 URL 核销。延迟复测通过，刻意改写重试体会失败。
- `blocked`　Mimosa 深度扫描 `scan-2026-12-25T22-05-00.864Z-9854b5999060` 的三份产物与 seal `7209e1270aa82130b7f1d9ecc455acd5907df579bc7f84e16311dfddadafea1c` 一致。42 条提示（15 高、27 中），比上版增加四条。三条涉及邻近弹幕的内存索引排序，无数据库调用。另一本机实验命令只允许调用者显式指定新的 JSON，独占创建。其余同上版类别。部分动态调用图未覆盖，结论仍为 `inconclusive`，未调整扫描策略或钩子。
- `blocked`　用户备考，逐站测试仍暂缓，未尝试绕过限制。实际页面、日常安装、自选服务、目标平板和线上同步未验证。以 [OB-VERIFY-001](PLAN.md) 恢复。

## 2026-12-26 v0.64.1 正式交付

- `structure regression`　`436df7a` 已推送 master，标签指向同一提交，[Release](https://github.com/a2787/ub-utils/releases/tag/v0.64.1) 已公开。发布时 tag、master 的 raw 均为 `0.64.1-storage-undo`，LF SHA-256 为 `d836ba073313ec01f614f90c7d0e0dc1f5b51f58553cc54556b140cd37c126d9`。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51817522234) 成功，解决换行误报。未改用户日常安装。下方为交付前原始记录。

## 2026-12-26 v0.64.1 交付前复核

- 本轮已获既定路线的交付授权。仅做桌面交付。OB-VERIFY-001 继续暂缓，不调用平台服务，不在日常配置安装。
- `structure regression` 独立 Chromium、Tampermonkey 5.5.1、网络隔离及合成评论。运行
  `node test/tampermonkey-offline.cjs --clean` 和无参数场景。旧版空配置复现一次本页通知导致的
  `personalization` 初始化异常，重载后建立合成名单。候选首装无异常，升级保留原身份，旧历史不能误删。
  A 页新增、B 页撤销、A 页恢复上一快照成功。另以一次写入异常注入，B 页核实原值仍在，重试后刷新核对 3 条。
  `node test/userscript-upgrade.cjs` 补充同步本页通知回归，五键回放仍通过。真实存储配额与生产页面未测。
- `structure regression` OB-MAINT-007 用 `node test/userscript-assembly.cjs --isolated` 在独立目录拆出 AIContext
  再原位拼合，原始 1,238,792 字节及 LF、头部、闭包顺序一致，9 个负例均被拦截。重组物运行 run 22、state 58、
  ai-lifecycle、ai-context、code-health 均通过。Store 首次读入和跨页订阅、RecentActions 的持久化与页内撤销回调、
  AI.start 的路由/设置监听和取消仍归各闭包，纯语境转换无需 DOM。实验未证明双份源码可降低维护成本，保留单文件。
- `blocked` 通过已安装的本地 Mimosa MCP 复核，旧会话入口缺失已解决。封存扫描
  `scan-2026-12-25T16-43-41.001Z-0c6a87403893`，三份归档摘要及 seal
  `3d5d4e8d7adec1c2bc867ded990436644df84231039c1d73d5afa7fb61c2cbb5` 已核对。依赖 1 个，离线库无命中。
  38 条静态提示（14 高、24 中）均落在脚本。复核固定或显式配置的请求目标、内存数组排序、静态模板与
  textContent、测试替身、参数化查询，属于已分诊类别。动态调用图覆盖不全，扫描结论仍为 `inconclusive`。
  未调整策略、Git 钩子或 CI。未把扫描结果视为无风险证明。

## 2026-12-26 v0.64.1 最终回归与升级兼容

- `structure regression` 菜单、浮条和设置面板撤销最后一个人时，模拟主键写入失败，三处均提示未确认落盘。
  原存储不变时可在「备份与同步」重试保存。原操作内容改变或其他标签页已写入时，拒绝重试写空。
  `node test/state.cjs` 58 项和 `node test/ui-settings.cjs --undo-only` 17 项通过。
- `structure regression` `node test/userscript-upgrade.cjs` 从本地公开提交读取 v0.64.0，在隔离浏览器生成合成数据。
  候选首次加载后名单及设置、快照、提示词、反馈、撤销历史五个 GM 值逐字节一致。旧历史无删除权。
  新版添加后重载，只撤回新身份，仍有 5 份快照。未使用真实用户环境。
- `structure regression` 最终候选执行 `node test/maintenance-check.cjs --local-only`，55 步通过，内含 37 组本地回归
  （34 组共用基线及 3 组补充检查）。其中状态 58 项、设置界面 29 项（含上述撤销专项）、快捷屏蔽 44 项、
  适配器 28 项、性能 8 项。另在独立副本运行 `node test/degraded-storage.cjs`，扩展桥与存储降级 15 项通过。
- `structure regression` 脚本 23,077/23,500 行、CSS 116,407/120,000 字符、空 catch 113/114。
  脚本安装头只变更版本号。见[五项计划收尾](plans/2026-12-26-plan-closure.md)，维护成本评估独立列入 OB-MAINT-007。
- `blocked` 逐站验证按用户要求暂缓，未在实际安装环境验证候选，也未取得本轮公开发布授权或新版本远端 CI 结果。
  下次按 [OB-REL-003](PLAN.md#活动项) 用隔离环境的合成名单核对跨页通知、旧记录和最后一人撤销，再核对交付链。
  逐站补验、真实模型和双设备合并各自保留原有限制。
- `blocked` 当前会话未提供 Mimosa 的 `security_scan_start`，本轮未做提交前封存扫描，未修改钩子。提交前从[维护流程 §5](../MAINTENANCE_WORKFLOW.md#5-验证矩阵)恢复该项。

## 2026-12-25 v0.64.1 桌面维护接手与本地修复

**接手核对**

- 对照历史需求、提交、Release 和实际更新地址。远端 master、当前 HEAD 同为 `a775fcf140198a7f69c9bcc6ea3c02769033f413`，包含发布后的文档回写。公开 tag 与 master 的 raw 脚本、Git 源码逐字一致，LF 摘要 `45751d9a0e30777af6a0db484eefab7792c01035a0b1d83e7f460aaf602063b8`。日常 Chrome 版本的最近现场记录仍是 11 月 23 日。
- GitHub Actions 最近四次运行 `45134269188`、`45115154236`、`45115019322`、`45114309265` 均在源码摘要核对失败，后续矩阵未执行。文档原记 Windows CRLF 值，CI 检出为 LF。保留历史数值，只改候选校验口径。见[对应运行](https://github.com/a2787/ub-utils/actions/runs/45134269188)。未更改 CI 配置。后续推送后再核对实际远端结果。
- 保持原生右键、六平台本地过滤、默认手动 AI 和用户确认边界。未新增平台或选择器，不做平台写入，不使用个人名单。MV3 只作历史夹具。平板与真实双设备互测维持封存，旧 HTTPS 健康记录不能证明当前服务可用。

**修复证据**

- `structure regression` 旧版合成读取异常后保存设置，名单由 1 变 0。待写冲突后重试，名单由 2 变 1。当前候选按主键、快照、提示词、反馈和同步基线分别检查。缺失与首次安装分开，确认后才从非空备份重建。拒绝空同步不污染下一次保存。
- `structure regression` 旧版浮条撤销 B 后菜单仍先取 B，旧批量还可误删重加身份。当前三入口共用操作和归属，覆盖两键乱序、无归属历史、损坏历史、关联备注、AI 补充前后撤销。跨页写前复读不能替代原子事务，原页临时回调无法跨重载恢复。
- `structure regression` 旧版同页 260 条再增 1 条会发送第 4 批 21 条。候选自动发送 80+80+80，剩余 21 条可手动处理，换页重置。未核查事实延后，更换配置或路由后丢弃迟到响应。客户端限制不证明真实模型判断准确率。
- `structure regression` 旧版发布工具首次未命中时会引用未定义的 `promisify`。模拟命令覆盖冲突参数、重试、超时、错误响应、既有 tag 和 master 前进。已发布但 raw 未核清时退出 3，不重复创建 Release。
- `structure regression` 聚焦检查通过。状态 56 项、产品 10 项、撤销存储 15 项、设置撤销专项 14 项、快捷屏蔽 44 项、AI 审核 28 项、AI 生命周期 10 组。另在临时工作副本用独立 Edge 测试配置执行 `node test/degraded-storage.cjs`，15 项通过，未覆盖常用开发扩展。
- `blocked` 用户已暂缓逐站验证。未访问真实站点或登录态，也未复查日常安装、真实 AI、线上同步、平板端或更新后的远端 CI。访问限制的具体原因未测。保留原有缺口至 [OB-VERIFY-001](PLAN.md#活动项)。

## 2026-11-23 v0.64.0 Personal 2.0 一键屏蔽与诊断收口（已公开发布）

- 改动：快捷/作者入口无确认直提并共用 `commitBlock`，批量/弹幕/UID 保留确认，`bili:dmhash` 从共享 `.ob-quick` 进入仍按 `danmaku` 确认；撤销 toast 默认 10 秒并可配，新增「撤销上一次」与最近操作；Health 卡聚合存储/备份/日志失败；日志 7 天/5 千条/2 MiB，坏备份读取不覆盖；设置 IA、更新终态、README/docs 拆分、CI/code-health、通用 release 脚本。
- `structure regression`：quickblock 44/44、run 22/22、adapters 28/28、state 9/9、ui-settings 16/16、dark-mode 18/18、rule-manager 5/5、rule-samples 10/10、danmaku-auto 8/8、weibo-replay 13/13、degraded-storage 15/15、ai-screening 25/25、7 个 headless AI 套件 exit 0、code-health 114/22702/116407、docs-check PASS。最终全量维护矩阵本地全绿；隔离真站探针仍按下方标签记录。
- `real-site verified`：2026-11-23 公开视频页 `bilibili.com/video/...`（未登录隔离 Chromium，0.64.0/sourceHash `d76c8a...`）读取 133 条语义记录（作品 1、评论 5、弹幕 127）；主/子评论快捷入口直提、toast 显示用户名、零占位隐藏、下一行补位、撤销恢复，根评论「屏蔽该楼回复」一次写入并撤销，exit 0。公开详情页 `weibo.com/...` 读取 28 条语义记录（帖子 1、评论 27）；回复行直提、独立隐藏、根评论保留、撤销恢复。专用 Chrome 登录态只读探针（扩展 0.64.0、sourceHash 一致，CDP 9222）：B站 `bilibili.com/page/...` content=8、微博 `weibo.com/page/...` content=6/users=6、抖音 `douyin.com/jingxuan/...` content=20，三平台 bridge=ready（1 尝试/0 拒绝）；未读取/导出 Cookie，未点击平台写入控件。
- `real-site verified`（安装态，2026-11-23）：用户手动更新日常 Chrome 的 Tampermonkey 后，新开 `bilibili.com/` 首页；`#ob-gear` 存在且 `data-ob-version=0.64.0`、`data-ob-build=0.64.0-personal-oneclick`、`data-ob-runtime=omniblock/0.64.0/0.64.0-personal-oneclick`。未读取账号/Cookie，登录状态未读取。
- `blocked`/`failed`：微博顶层虚拟列表 spacer 在本次两个详情页均不存在；B站列表/关注流未取得带作者的可测列表目标；专用 Chrome 知乎入口无可探测条目；贴吧/X 在本机 Chrome `Target.attachToTarget`/`Target.createTarget` 超时；`gateway-smoke` 需 Docker，未运行。
- 发布：`b9a7e3e` 已推送 master；附注 tag `v0.64.0` 指向该提交并已推送；GitHub Release [v0.64.0](https://github.com/a2787/ub-utils/releases/tag/v0.64.0) 已创建；tag 路径 raw 第 1 次核对返回 `@version 0.64.0` / `0.64.0-personal-oneclick`。发布前全量清单 37 项通过，degraded-storage 15/15；未执行平台写入。
- 源码核对：tag raw 与 Git blob 的 UTF-8 LF SHA-256 均为 `45751d9a0e30777af6a0db484eefab7792c01035a0b1d83e7f460aaf602063b8`；工作区 CRLF 快照为 `d76c8a24c515cba52fa08fca0354e3fa01a240c4d05f6cc66aec55d37939ac6a`，规范化行尾后与 raw 一致。

## 2026-11-19 v0.63.4 三项可发现性改进（已公开发布）

三项同属可发现性改进，合并为 0.63.4 单一发布：

- 控制坞收起态齿轮常驻可见：桌面端控制坞（FloatingDock）收起态下设置齿轮 `#ob-gear` 原被 `transform: translateX(32px)` 推出可视边缘只露一条边（2026-11-18 B站/微博/知乎/贴吧四平台桌面实测截图全部看不到，仅靠 DOM `aria-label="打开 OmniBlock 设置"` 确认存在）。改为 `transform: translateX(0); opacity: .55`（常驻可见但刻意低对比度），悬停/键盘聚焦由既有 expanded 规则恢复 opacity 1；其余不变——其他工具按钮仍悬停展开、1800ms 自动收起保留、触控端完全未动。
- 设置面板「规则」分组填实：该分组原本只有两段指路文字、零控件，用户按导航点进去扑空。现加入 B站/抖音规则管理两个按钮（`#ob-rules-bili` / `#ob-rules-douyin`），复用 `openKeywordManager`；分组 1 原按钮保留（`test/rule-manager.cjs:171-172` 依赖 `#ob-open-rules-*` 选择器）。该函数用硬编码 adapter，不读当前平台——实测在微博页点击也能打开对应平台管理界面。
- 首次访问一次性提示：新用户首次在某站点挂载后，齿轮左侧显示两行浮条「OmniBlock 已启用 / 本地内容屏蔽工具，点右下角 ⚙ 设置」，可点 × 关闭。标志位存独立键 `omniblock:ui-hint:v1`，直走 `GM_getValue`/`GM_setValue`，不经 Store/persist/键白名单（避开 v0.63.3 数据层闸门最敏感路径的高频写）；读失败按"没提示过"处理；降级态可显示但零写入（以 HEAD 基线对照 `writesByKey` 证实）；点齿轮也算已知入口。
- `structure regression`：完整 24 脚本矩阵 23 通过——`test/run.cjs` 20/20（E/E2/E3/E4/E5 全过）、`test/state.cjs` 9/9、`test/userscript-product.cjs` 7/7、`test/adapters.cjs` 28/28、`test/quickblock.cjs` 38/38、`test/degraded-storage.cjs` 15/15（确认存储层未被 UI 改动影响）。本轮无真实站点验证（仅本地夹具）。详见 [v0.63.4 完整条目](../changelog/v0.63.4.md)。

## 2026-11-18 v0.63.3 数据层空态覆盖拒绝（已公开发布）

- 改动：`Store.persist()` 新增数据层空态覆盖拒绝——内存身份键数归零、上次成功落盘仍有真实名单时，除 5 类显式动作（`remove-person`/`remove-identities`/`import`/`restore`/`undo-identity-link`）外一律拒写；新增 `countIdentityKeys`、`isDefaultState`、`EXPLICIT_EMPTY_REASONS` 白名单、`lastPersistedIdentityCount` 基线、`emptyOverwriteRefusals` 指标。补 v0.63.2 缺口：其 degraded 闸门为一次性布尔、永不重算，"桥接健康+内存空态"仍可能覆盖真实名单。
- `structure regression`：`test/degraded-storage.cjs` 新增 C-1/C-2a/C-2b/C-3/C-2c，15/15（C-1 唯一旧代码必失败（旧代码把磁盘 2 个身份清成 0）；C-2c 在无闸门旧代码上靠 `undefined===undefined` 通过，锁定"闸门已加、undo 回调漏配白名单 reason"半成品态，防本轮不完整实现误伤合法撤销，均留证）；`test/run.cjs` 20/20；`node --check`、`git diff --check` 通过。**本轮无真实站点验证**。
- 限制：未改 degraded 状态机；纯 Tampermonkey 路径仍无层 2 兜底；新拒绝计入 `persistMetrics.failures` 并置 `lastOk=false`，面板通用写入失败提示覆盖该错误码（未定制文案）；其余 8 个测试脚本 pageerror 判定本轮已修（见下方摘要）。
- 已知限制（有意取舍）：`sync-merge` 的 reason 不在白名单，远端下发空名单（他设备删光所有人）时本机拒写，合法跨设备清空无法经同步完成；宁可拦一次合法清空也不许空态覆盖真实名单（被拦可本机手动删除补回，被覆盖不可恢复）。账户级加密同步尚无真实站点验证（OB-SYNC-001 三项验收为空），该取舍当前无线上影响。
- 门禁变化（AGENTS.md:97-99 要求，该文件仅余 312 字节按冲突记此）：`docs-check.cjs` 删恒假"工作区干净"检查，新增 README 公开版本不得超前于 `@version`、PLAN 活动区不得残留 `status: verified` 两条（README 声明找不到时报错而非静默跳过，防措辞漂移使检查失效）；`run.cjs` 退出码由"只看断言"改为"断言+pageErrors+console.error"，FAILED 打印 FAIL CATEGORY。

## 早期日期条目归档

- [2026-10-30 两项原始记录](plans/2026-12-25-current-history-archive.md)保留了存储事故恢复、桥接修复和当时的验收证据。
- 2026-10-29 及之前的日期条目见 [11 月归档](plans/2026-11-18-current-history-archive.md)与[历史索引](HISTORY_INDEX.md)。
- 本轮补充事实（2026-11-18）：B站热门页/微博首页 `real-site verified`；B站首页/视频页与知乎/贴吧 `blocked`；存储闸门真实存储下未验证；8 脚本 pageErrors 门禁升级、断链 15→0。详见 [v0.63.3 条目](../changelog/v0.63.3.md)。

## 当前边界摘要

- 运行时、桥接、身份索引和页面暂停见[架构](../architecture/ARCHITECTURE.md)。用户可手动屏蔽，启用的关键词规则可在本机自动命中。AI 只能提议。
- B站/抖音弹幕会话按视频隔离；统一内容弹窗按平台提供评论、弹幕、AI、关键词标签，正文采集排除操作文字，身份缺失不生成可执行入口。
- AI 入口只保留用户配置的 provider 直连、脱敏、最多 80 条分批、人工确认和事实核查保守门禁；本机 loopback 网关仅属于历史兼容/评测路径，不能作为当前 userscript 默认方式。B站新增后台 UID 增强遵守 OB-AI-012 的暂停/取消/hash-only 约束。
- 账户同步必须由用户点击“立即同步（合并）”触发。名单、可同步设置、提示词和反馈在客户端加密。API Key、密码、同步口令、令牌和日志不进入同步文档。
- `real-site verified` 的当前只读入口与阻断以本文件顶部和版本条目为准；未判定登录、验证码、根评论 partial、模型精度和平台写入不能从夹具推导。

## 历史事实路由

- 2026-08-29 至 2026-09-05 的治理、B站入口/身份、微博虚拟列表与作品级读取等已关闭或阶段性条目，保留在 [HISTORY_INDEX.md](HISTORY_INDEX.md) 指向的计划和 `LEGACY-HISTORY.md`；本页只保留当前发布构建、最近证据和仍影响当前决策的限制。
- 需要追溯旧版本的具体数字、根因或当时发布状态时，按历史索引读取对应归档，不用旧条目覆盖当前候选事实。

## 汇总证据

### `structure regression`

- 最低检查和完整矩阵见[维护流程 §5](../MAINTENANCE_WORKFLOW.md#5-验证矩阵)。结果按日期记录，历史数字在对应版本条目中。

### `real-site verified` / `blocked`

- 2026-09-09 维护总检：`bilibili.com/video/...` 读到 1 条作品、3 条评论、210 条弹幕；`weibo.com/...` 详情读到 1 条帖子、12 条评论 AI 记录（页面评论行 12 条）。匿名入口的知乎登录墙、贴吧滑块、X 登录墙、抖音验证码、微博 spacer、B站根评论分页和动态 UID 仍按 `blocked`/`partial` 记录；专用 Chrome 不再沿用匿名结论；探针只读，未读取凭证或执行平台写入。其他平台日期、页面形式和样本量保留在各自 dated 条目。

## 常用命令

本地总检用 `node test/maintenance-check.cjs --local-only`。无参数会访问真实站点。
需要定点复测时用 `node test/state.cjs`、`node test/recent-actions.cjs`、`node test/userscript-product.cjs`、
`node test/ai-lifecycle.cjs`。发布工具模拟用 `node test/release-verification.cjs`。
登录态另需当轮授权，模式说明见[维护流程](../MAINTENANCE_WORKFLOW.md#5-验证矩阵)。

## 下一项最有价值的验证

优先用自愿盲读区分讨论规范和个人偏好，另编未见弹幕核对指向、转述和被拒后的行为。恢复逐站验证后先检查安装构建，再查 B站作者列表、微博虚拟占位、知乎条目、贴吧和 X 浏览器连接、抖音实际入口。
历史网关 `gateway-smoke` 需要 Docker，未作为正式脚本验收。平板线及双设备测试的重启条件见 [PLAN](PLAN.md)。
