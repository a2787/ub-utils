# OmniBlock 当前维护状态

更新时间：2026-12-26

## 当前版本

- 桌面 Tampermonkey 用户脚本已公开 [v0.65.1](https://github.com/a2787/ub-utils/releases/tag/v0.65.1)，构建 `0.65.1-scoped-undo`。下列版本与摘要对应功能提交，后续文档和独立实验不改变发布脚本。
- 最近验证的源码快照：`976e8011b85f7df5325b210a42a0d85b936e105c`（已提交版本 v0.65.1）
- 当前候选源码 SHA-256：`c5267fd27e81f6f3b51afdcc0a75be25cf7cb260f9eac28ef99c17dbdfb14b1e`（UTF-8，CRLF 转 LF，保留末尾换行）
- [本版行为与回退](../changelog/v0.65.1.md) · [计划](PLAN.md) · [决策](../decisions/0005-context-review.md) · [语境实验](../../scripts/context-lab/README.md)

## 2026-12-26 复核引文归属

- `structure regression`　OB-AI-034。隔离浏览器向 v0.65.1 送入合成回复与模型返回。只摘“……”作为拒绝，全角双引号或同类嵌套引文内的复述充当另行赞同，这三种情形各产生 1 条待审建议。全局、临时名单均未改变。

## 2026-12-26 反话、责任与批评

- `structure regression`　OB-AI-032。[预设与出处](../../scripts/context-lab/PRAGMATICS.md)。12 条开发材料试跑时，4B 用例子和换序后仍把三句批评都选为取笑。固定从开发材料估计平均偏向。新题只在全部方法定稿后编写。不能以开发分数证明有效。
- `structure regression`　`node --test scripts/context-lab/prag-test.cjs` 12 项。封存前复现位置偏好数学平分因浮点误差进入 H、完整场景可跨套复用。已增加数值平分、两种拼接顺序、选段遮盖和门槛反例。单段不报定位命中。
- `structure regression`　方法 `bedc8f7` 封存后，另编 144 条换对象、72 条换事和 48 条独立题。去重后每模型 4544 次请求。题目经机器辅助审读与措辞修订，未用测试模型预筛。材料与请求清单见[独立封存](../../scripts/context-lab/prag_seal.cjs)。
- `structure regression`　029 至 031 的工具与文档已随 `413ec7e` 推至 master，[GitHub Actions](https://github.com/a2787/ub-utils/actions/runs/51891505117) 完成。脚本摘要与 v0.65.1 相同。

## 2026-12-26 阅读目的与独立试写

- `structure regression`　OB-AI-031 在编题前提交[排序方案](../../scripts/context-lab/READING.md) `e426c57`，5 项人工合成反例验证了换标不改模型输入、举例的分母、位置、记录和重抽。尚无读者结论。
- `structure regression`　OB-AI-030 的人工进程替身在旧实验启动器中复现权重核对期间取消仍调用启动一次。独立试验台改用单独的[交互启动器](../../scripts/context-lab/studio_runner.cjs)，13 项输入、取消和退出替身测试通过。旧研究运行方法保持冻结。
- `structure regression`　OB-AI-030 另用人工替身复现进度无响应无法结束、重复编号重跑，回环占用测试在只核服务响应时会收到人工试句。改为带取消和限时的通知、递增序号，每次请求先核实连接所属进程。占位服务现在收到 0 字节，18 项宿主与进程测试通过。
- `structure regression`　OB-AI-031 三组分别编题，216 条新发言和 36 句目的在 `b252d43` 封存，6 项数据与排序测试、3 项本机编辑解析与页面生成测试通过。见[阅读目的实验](../../scripts/context-lab/READING.md)。
- `structure regression`　OB-AI-030 [同句试验台](../../scripts/context-lab/STUDIO.md)。按文中命令在 Windows 核对固定页（123567 字节，SHA-256 `1f2b11038b7ab71ba3c59389862cc1fe537dadf312daf622e0226ee0f155c564`）和本机试写。648 侧判断、1944 次手选、7 种宽度通过。2B 和 4B 的完成、取消、关闭及 2B 意外退出均确认本次 PID 和端口已释放。首题 4B 单句从录制的保留变成待定，页面已能逐项报告同款录制差异。复演不保证完全相同。
- `structure regression`　OB-AI-031。首轮按[阅读目的实验](../../scripts/context-lab/READING.md)的命令核对固定页（64546 字节，SHA-256 `4d89c34fea1aeed33bea7422a8c36e9369e9c9dc0577b28a329e447c2046a484`）。初排前四符合目的的位置单字 106/144、语义 119/144，净增 13 个位置，弹幕仅净增 1 个。排除正反例后同分母下，语义排序举例前 1824/2304、举例后 1845/2304，话题配对区间含零。未达到扩大试用的联合条件。
- `structure regression`　本机 BGE 试读在浏览器与 Python 间重算 3024 个整数，26 个相差 1，36 个初排和 576 种举例的完整顺序均一致。自拟输入、撤销、结果过期、清空和窄屏回归通过。固定页无网络依赖，含模型的自拟版仅在本机。三项实验不涉及安装脚本。
- `structure regression`　OB-AI-031 封包前复现三个问题。举例后的目的提示仍比较全组，带上文 180 单元回填可能超长，错误张量经展平仍能给出排名。另补离页释放。修复后 20 项本机组件测试通过，提示全 576 种组合重验。**最终固定页** 64736 字节，SHA-256 `5bb35443a37e8128182fb6bd2a6174bf9368cd915f536e081a6e48f188b2abb0`。自拟页重新验证与上条顺序相同，180 单元带上文可原样往返。模型权重和计分未改。
- `structure regression`　原试句工具共用本机张量读取，`node test/context-local-page.cjs <本机页> <摘要> --all` 复核 312/312 与封存输出一致。所有研究合成反例 `node scripts/context-lab/check.cjs` 134 项、`node test/ai-context.cjs`、维护与发布工具反例通过。
- `blocked`　没有访问逐站页面、收集真实弹幕或获取真人阅读反馈，合成结果仅代表这批题。

## 2026-12-26 同句三境

- `structure regression`　OB-AI-029。[独立方法](../../scripts/context-lab/TARGET.md)已定稿，8 组 Node 反例和 4 组 Python 合成单测通过。2B 在旧题上可分步定位并按句复核，也观察到顺序改变导致的分歧。无产品改动。
- `structure regression`　方法提交 `3645b0c` 后另编 18 组九格、54 条配长题，9 项 Node 检查通过。旧题、同文、类别、位置和去标注回放已核。每模型 1530 个待录制输入。
- `structure regression`　OB-AI-029 在 `b7d119e` 题库上完成两种模型各 1530 次和三种辅助定位。运行 `node scripts/context-lab/target_score.cjs` 与 `node scripts/context-lab/target_links.cjs --json` 可复算。完整背景改为两次定位一致后只读一段，交叉题 2B 从 64 到 63、4B 从 62 到 69，各 162 条。4B 最终正确定位 157 条，其中 90 条仍判错。独立配长题分别从 30 到 23、18 到 15，各 54 条。两种方法均未达标。10 项对照测试通过，继续保留例句和错因。

## 2026-12-26 弹幕指向和立场

- `structure regression`　OB-AI-027。[独立离线实验](../../scripts/context-lab/DANMAKU.md)将已有的 444 条弹幕转为开发数据。折外选轮已固定。新增 216 条合成题，五路输入去重为 924 个，题库先于首次推理封存。没有改动发布脚本。
- `structure regression`　开封前复核发现 027 的 18 条短句应审与 18 条待定可由句长分开，不能据此推出学会语境。冻结程序比预设文字多一项对照否决。独立检查 `dm_audit.cjs` 分开报相对指标、对象对照和原合并结果。已验证错配背景持平的反例。OB-AI-029 另设同句与同长对照。
- `structure regression`　OB-AI-027 终测。四种方法共 3696 次本机推理。对象题 24 组各有 4 格，四种方法均无整组全对。忽略无关干扰时，直接问答减少 11 条误送，也少找回 17 条。三种新方法均未满足相对目标，原问答也不适合自动处理。
- `structure regression`　OB-AI-028。仓库根目录 `node scripts/context-lab/dm_replay.cjs danmaku.html` 生成单页，140592 字节，SHA-256 `e8654ec3bbf04cf0376bc5c4c2aa5810f76d760ba05ddc3cf225e48e51ad105c`。用 `node test/context-danmaku.cjs` 和传入成品路径两种方式核对 216 条、3456 组对照、275 个筛选定位和 144 个同组搭配。覆盖 320、390、768、940、1280 像素，未观察到外连、下载、存储写入或页面异常。选择留本页，独立于脚本，回退仍可用 0.65.0 两份附件。
- `structure regression`　`node test/ai-context.cjs` 已纳入第三份回放。`node scripts/context-lab/check.cjs` 89 项，Python 三组单测 7、7、6 通过。只用合成数据。无真人答卷，OB-AI-027 余项及逐站观察仍为 `blocked`。

## 2026-12-26 v0.65.1 原页撤销和临时反馈

- `structure regression`　OB-UI-006 交付时 master 和 v0.65.1 标签均指向 `976e801`。Release 与说明回读一致。标签和分支两个 raw 读回均为 1,244,183 字节，LF SHA-256 与上方快照一致。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51863025607) 成功。实验页继续用 v0.65.0 的两份附件。

- `structure regression`　`node test/maintenance-check.cjs --local-only` 共 55 步通过，含 37 组本地回归。`node test/ai-context.cjs` 下的 36 组讨论复核、两种 4B 旧双消息回放与两份 HTML 回放符合原有预期。LF、CRLF 文档门禁均通过。

- `structure regression`　OB-UI-006。旧版先全局屏蔽甲，再本作品隐藏乙，菜单错误移除甲，分段仍显示 4/5。新测试 `node test/ai-scoped-undo.cjs` 用人工合成的五条弹幕，含同人同句不同进度和同时同句不同人。菜单、面板、逐项和浮条撤销后均按字节恢复 5/5，甲及全局历史不变。另验分 P 变化、过期按钮、无额外 UID 任务。只验重新取段。
- `structure regression`　临时确认的正文此前同时进入正反馈和规则样本两个 GM 键。现在本页确认不再写入，`test/ai-screening.cjs` 混合审核保留全局项的样本和正反馈，补充前菜单撤销、迟到回调、补充后逐项撤销及旧 hash 拒绝场景通过。旧数据与主动反馈不变。全局名单写入失败时显示未确认落盘并能撤销。
- `structure regression`　`node test/recent-actions.cjs` 29 组，覆盖同毫秒、主名单和历史乱序、短暂读取失败、过期面板、跨页移除后重加和超过 20 条的混合撤销。OB-MAINT-008 收束页面信号、脱敏、控制坞和审核重复分支，内存对照 v0.65.0 的 24 条信号观测、9 组脱敏和 48 种进入离开组合一致。行数 23,484/23,500，CSS 117,146/120,000，空 catch 110/110，未抬高上限。
- `structure regression`　`test/userscript-upgrade.cjs` 从 v0.65.0、v0.64.1、v0.64.0 升级并重载，5 个 GM 值不变。前两版保留带归属的撤销，最旧版拒绝无归属记录。隔离 Tampermonkey 5.5.1 以合成数据跑 `tampermonkey-offline.cjs` 首装和三路升级，跨页撤销、快照与重试通过，只有 0.64.0 自身首次启动复现一次旧异常。Edge 独立目录 `degraded-storage.cjs` 通过 15 项。隔离重组与工作区原稿 1,267,666 字节一致。
- `blocked`　Mimosa 深度扫描 `scan-2026-12-25T23-03-52.389Z-128340bb07e8` 的三份产物与 seal `308820b36752dddf85d8d7a8e4f4f3f8b7526f0dfdf24c83aeda5e6e555ae680` 一致。18 个选中文件读取和解析无失败。提示 15 高、27 中，与 v0.65.0 同类同数。威胁建模与发现为部分覆盖，动态调用及跨文件可达性不完整，结论仍为 `inconclusive`。
- `blocked`　逐站、日常浏览器、登录态、用户自选模型、平板与线上同步均未验证。保留 [OB-VERIFY-001](PLAN.md)。

## 2026-12-26 v0.65.0 正式交付与弹幕补验

- `structure regression`　OB-REL-004。master 和标签 v0.65.0 交付时均指向 `98424e2`。两个 raw 的 LF SHA-256 为 `4face652004046abf0155653da54e55f294130f55723c869a0949aba121efd5c`。[Release](https://github.com/a2787/ub-utils/releases/tag/v0.65.0) 及两份 HTML 附件已回读，盲读 72,650 字节，回放 175,448 字节，下载摘要与发布说明一致。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51857129723) 成功。
- `structure regression`　另用合成分段和原脚本构造实际请求，将一组四格弹幕分别交给本机 Qwen3.5 2B 和 4B，每个模型四次均未送审，含应复核的漏审。4B 曾把玩笑误作针对真人的回复，未通过证据检查，首条另遇一次超时重试。只作排错记录，不计入独立测评，不外推线上表现。下一轮优先区分直接回复和邻近线索。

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

- `structure regression`　`436df7a` 已推送 master，标签指向同一提交，[Release](https://github.com/a2787/ub-utils/releases/tag/v0.64.1) 已公开。发布时 tag、master 的 raw 均为 `0.64.1-storage-undo`，LF SHA-256 为 `d836ba073313ec01f614f90c7d0e0dc1f5b51f58553cc54556b140cd37c126d9`。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51817522234) 成功，解决换行误报。未改用户日常安装。详见[交付前原始记录](plans/2026-12-26-v0641-validation.md)。

## 2026 年 11 月桌面现场与限制

[11 月三版记录](plans/2026-12-26-november-validation.md)保留 v0.63.3 至 v0.64.0 的升级、验证与历史安装事实。最近有日常安装观察的是 11 月 23 日的 v0.64.0。未据此推断当前版本或登录态。旧版的同步清空限制见原文。后续页面补验见 [OB-VERIFY-001](PLAN.md)。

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
