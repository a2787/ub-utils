# OmniBlock 当前维护状态

更新时间：2026-12-26

## 当前版本

- 桌面 Tampermonkey 已发布 [v0.65.2](https://github.com/a2787/ub-utils/releases/tag/v0.65.2)，构建 `0.65.2-discussion-evidence`。
- 最近验证的源码快照：`b23a73bfb10776474bbc7f18baa01208a982c887`（已提交版本 v0.65.2）
- 当前候选源码 SHA-256：`86c060ddf608ad865eafb009a7d0d25deb098b2075471fd89f9e9e9be9ab8def`（UTF-8，CRLF 转 LF，保留末尾换行）
- [本版行为与回退](../changelog/v0.65.2.md) · [计划](PLAN.md) · [决策](../decisions/0005-context-review.md) · [语境实验](../../scripts/context-lab/README.md)

## 2026-12-26 v0.65.2 交付

- `structure regression`　OB-REL-005。发布工具预检、37 组回归通过。远端 master 和附注标签 v0.65.2 在交付时均指向 `b23a73b`。公开 Release 说明与提交稿相同。两条 raw 地址首次读回均匹配，再独立回读均为 HTTP 200、1244576 字节，版本、构建和 LF 全文一致。[GitHub Actions](https://github.com/a2787/ub-utils/actions/runs/51904564333) 首次运行成功。后续研究与交接不改这个功能标签。
- `blocked`　未检查日常浏览器中是否收到更新。恢复逐站验证先核构建。

## 2026-12-26 复核引文归属

- `structure regression`　OB-AI-034。隔离浏览器向 v0.65.1 送入合成回复与模型返回。只摘“……”作为拒绝，全角双引号或同类嵌套引文内的复述充当另行赞同，这三种情形各产生 1 条待审建议。全局、临时名单均未改变。
- `structure regression`　`node test/ai-discussion.cjs` 新增两组在旧版失败，首轮候选 38 组通过。`node test/userscript-upgrade.cjs` 四条升级路径各保留 5 个 GM 值。0.64.0 无归属撤销仍被拒绝。
- `structure regression`　OB-AI-034/035 在第一版候选复现 5 组失败，包括兼容分解符号冒充文字、跨界摘录、英文撇号、旧按钮及只有省略号的事实摘录。修复后 `ai-discussion` 41 组、`ai-fact-integration`、`ai-retrieval`、`ai-screening` 通过。标题只摘省略号由 1 条候选改为暂缓，旧按钮不再打开反馈框或关闭新面板。
- `structure regression`　最终 42 组 `ai-discussion` 及四路 `userscript-upgrade` 通过。隔离重组与原稿字节相同。脚本 23490/23500 行。另跑 `node test/tampermonkey-offline.cjs` 的默认、`--clean`、`--discussion`、`--previous` 和 `--legacy`。隔离 Tampermonkey 5.5.1 首装和从 0.65.1、0.65.0、0.64.1、0.64.0 升级通过。最旧版自身首次启动有一次已知异常。另测 Edge 存储降级 15 项无页面错误。
- `blocked`　Mimosa 深度扫描 `scan-2026-12-26T05-09-31.389Z-9bcfd0b812be` 三份产物与 seal `7af0457a7bb72df30ed34301861a6878a301e0c1786ec21ac2023150cfff8b22` 一致。26 个选中文件读取解析无失败。15 高、28 中、1 低。比 v0.65.1 多两条。逐项复核 `dm_joint.py` 的固定随机序列只用于重排训练样例，存档由本机命令独占新建；安装脚本同名 `run` 与此 Python 入口没有调用关系。威胁建模及发现覆盖不完整，仍为 `inconclusive`。
- `structure regression`　OB-MAINT-009。首轮本地总检在模拟检查更新时提前读到“正在检查…”。注入 650 毫秒响应，在旧夹具复现两处失败，下一次还会误读前次结果。改为等本次回调并核对次数、提示和打开地址。`node test/run.cjs --no-artifacts` 22 项通过。内存中模拟无返回和额外开页，两项均按预期失败。
- `structure regression`　第二轮总检 QB-M 在发送者仍准备时提前读取。内存中将准备起点延迟 205 毫秒，旧夹具读不到确认框，之后两人确认框出现。新夹具限定 3 秒内出现，同时核对准备中和点确认前两个 hash 均未入名单。同一反例通过。
- `structure regression`　`node test/maintenance-check.cjs --local-only` 55 步通过，含 37 组本地回归。没有调整门槛。发布前归档 027 至 031 的原始验收记录。
- `blocked`　逐站验证按要求暂缓。未验证真实内容、本人浏览器安装、模型服务与平板。

## 2026-12-26 整理复读与保留异议

- `structure regression`　OB-AI-039。先锁定[同义、异议和新增信息](../../scripts/context-lab/ECHO.md)的判据。独立穷举至五节点的 1100 张图及三句间 729 种有向关系。少连一对反而可能使另一对错成组，分别计入。录制器在内存反例中放行了零宽空格与方向控制，现与出题端同时拒绝。超长文档反例原未阻断，已登记大小门禁，维护、发布模拟与两种行尾通过。
- `structure regression`　方法 `83d8e37`。分三类各编 12 组。初稿的补充句总以原话开头，已重新改写，另做一次独立机器混排审读并修订指代、限定和歧义。与旧题库清单 2608 项比对规范化整句后锁定 216 句、540 对。补充句平均 13.3 个 UTF-16 单元，原话 9.6 个，长度仍可能暴露类别。
- `blocked`　没有真实分段或读者共识。只比较合成材料，不用重复度决定隐藏。

## 2026-12-26 抽走关键的一幕

- `structure regression`　OB-AI-036。旧题复算与独立计分反例通过。文档超限反例原先未被两个新入口拦住，补入预算表后维护与发布工具均通过，语境实验 152 项。方法 [2ea70d6](../../scripts/context-lab/TIMELINE.md) 固定后另编 24 组。混排审读为机器辅助编题，修订有歧义的表达后封存，未用被测模型筛题。
- `structure regression`　输入 `e4d14ed`，360 对编码。强制按语义第一找对 52/72，缺段 72/72、泛指 24/24 仍选择。加预设双阈值只找到 8/72，选错 1，缺段也选错 1，泛指不选。未满足扩大条件。下一轮把旧题对照与新题分开。
- `structure regression`　OB-AI-038。按动作找依据与 029 问法在 `3de2973` 定稿。另编 24 组，机器混排审读时发现两句也能解释为另一幕，调整后封存。合计 2016 个请求，两批单列。未用 Qwen 或 BGE 预筛。
- `blocked`　没有自愿读者复核或真实弹幕。画面说明为自编文字，不能据此判断时间窗或真实用户的意图。

## 2026-12-26 反话、责任与批评

- `structure regression`　OB-AI-032。[预设与出处](../../scripts/context-lab/PRAGMATICS.md)。12 条开发材料试跑时，4B 用例子和换序后仍把三句批评都选为取笑。固定从开发材料估计平均偏向。新题只在全部方法定稿后编写。不能以开发分数证明有效。
- `structure regression`　`node --test scripts/context-lab/prag-test.cjs` 12 项。封存前复现位置偏好数学平分因浮点误差进入 H、完整场景可跨套复用。已增加数值平分、两种拼接顺序、选段遮盖和门槛反例。单段不报定位命中。
- `structure regression`　方法 `bedc8f7` 封存后，另编 144 条换对象、72 条换事和 48 条独立题。去重后每模型 4544 次请求。题目经机器辅助审读与措辞修订，未用测试模型预筛。材料与请求清单见[独立封存](../../scripts/context-lab/prag_seal.cjs)。`dc20d82` [CI](https://github.com/a2787/ub-utils/actions/runs/51897010924) 通过。
- `structure regression`　029 至 031 的工具与文档已随 `413ec7e` 推至 master，[GitHub Actions](https://github.com/a2787/ub-utils/actions/runs/51891505117) 完成。脚本摘要与 v0.65.1 相同。

## 2026-12-26 弹幕、试写及排序验收

- `structure regression`　[027 至 031 原始验收记录](plans/2026-12-26-reading-validation.md)保留合成弹幕、试写、排序与封包核验。029 的 4B 有 157 条找对人，其中仍判错 90 条。031 语义排序在 144 个位置中比单字多命中 13 个，其中 12 个来自帖子，弹幕仅多 1 个。举例后重排的区间含零。
- `blocked`　无真实个人偏好或真实站点效果证据。

## 2026-12-26 v0.65.1 原页撤销和临时反馈

- `structure regression`　OB-UI-006 交付时 master 和 v0.65.1 标签均指向 `976e801`。Release 与说明回读一致。标签和分支两个 raw 读回均为 1,244,183 字节，LF SHA-256 为 `c5267fd27e81f6f3b51afdcc0a75be25cf7cb260f9eac28ef99c17dbdfb14b1e`。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51863025607) 成功。实验页继续用 v0.65.0 的两份附件。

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
