# v0.65.0 与 v0.65.1 桌面交付和验收原文

仅追溯初版语境复核、临时反馈与撤销。维护者于 2026-12-26 从 CURRENT 迁出三节，改相对链接。只读历史，不追加新结论，不作现状依据。新事实写入[当前状态](../CURRENT.md)，更正另列历史索引。

## 2026-12-26 v0.65.1 原页撤销和临时反馈

- `structure regression`　OB-UI-006 交付时 master 和 v0.65.1 标签均指向 `976e801`。Release 与说明回读一致。标签和分支两个 raw 读回均为 1,244,183 字节，LF SHA-256 为 `c5267fd27e81f6f3b51afdcc0a75be25cf7cb260f9eac28ef99c17dbdfb14b1e`。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51863025607) 成功。实验页继续用 v0.65.0 的两份附件。

- `structure regression`　`node test/maintenance-check.cjs --local-only` 共 55 步通过，含 37 组本地回归。`node test/ai-context.cjs` 下的 36 组讨论复核、两种 4B 旧双消息回放与两份 HTML 回放符合原有预期。LF、CRLF 文档门禁均通过。

- `structure regression`　OB-UI-006。旧版先全局屏蔽甲，再本作品隐藏乙，菜单错误移除甲，分段仍显示 4/5。新测试 `node test/ai-scoped-undo.cjs` 用人工合成的五条弹幕，含同人同句不同进度和同时同句不同人。菜单、面板、逐项和浮条撤销后均按字节恢复 5/5，甲及全局历史不变。另验分 P 变化、过期按钮、无额外 UID 任务。只验重新取段。
- `structure regression`　临时确认的正文此前同时进入正反馈和规则样本两个 GM 键。现在本页确认不再写入，`test/ai-screening.cjs` 混合审核保留全局项的样本和正反馈，补充前菜单撤销、迟到回调、补充后逐项撤销及旧 hash 拒绝场景通过。旧数据与主动反馈不变。全局名单写入失败时显示未确认落盘并能撤销。
- `structure regression`　`node test/recent-actions.cjs` 29 组，覆盖同毫秒、主名单和历史乱序、短暂读取失败、过期面板、跨页移除后重加和超过 20 条的混合撤销。OB-MAINT-008 收束页面信号、脱敏、控制坞和审核重复分支，内存对照 v0.65.0 的 24 条信号观测、9 组脱敏和 48 种进入离开组合一致。行数 23,484/23,500，CSS 117,146/120,000，空 catch 110/110，未抬高上限。
- `structure regression`　`test/userscript-upgrade.cjs` 从 v0.65.0、v0.64.1、v0.64.0 升级并重载，5 个 GM 值不变。前两版保留带归属的撤销，最旧版拒绝无归属记录。隔离 Tampermonkey 5.5.1 以合成数据跑 `tampermonkey-offline.cjs` 首装和三路升级，跨页撤销、快照与重试通过，只有 0.64.0 自身首次启动复现一次旧异常。Edge 独立目录 `degraded-storage.cjs` 通过 15 项。隔离重组与工作区原稿 1,267,666 字节一致。
- `blocked`　Mimosa 深度扫描 `scan-2026-12-25T23-03-52.389Z-128340bb07e8` 的三份产物与 seal `308820b36752dddf85d8d7a8e4f4f3f8b7526f0dfdf24c83aeda5e6e555ae680` 一致。18 个选中文件读取和解析无失败。提示 15 高、27 中，与 v0.65.0 同类同数。威胁建模与发现为部分覆盖，动态调用及跨文件可达性不完整，结论仍为 `inconclusive`。
- `blocked`　逐站、日常浏览器、登录态、用户自选模型、平板与线上同步均未验证。保留 [OB-VERIFY-001](../PLAN.md)。

## 2026-12-26 v0.65.0 正式交付与弹幕补验

- `structure regression`　OB-REL-004。master 和标签 v0.65.0 交付时均指向 `98424e2`。两个 raw 的 LF SHA-256 为 `4face652004046abf0155653da54e55f294130f55723c869a0949aba121efd5c`。[Release](https://github.com/a2787/ub-utils/releases/tag/v0.65.0) 及两份 HTML 附件已回读，盲读 72,650 字节，回放 175,448 字节，下载摘要与发布说明一致。[Ubuntu CI](https://github.com/a2787/ub-utils/actions/runs/51857129723) 成功。
- `structure regression`　另用合成分段和原脚本构造实际请求，将一组四格弹幕分别交给本机 Qwen3.5 2B 和 4B，每个模型四次均未送审，含应复核的漏审。4B 曾把玩笑误作针对真人的回复，未通过证据检查，首条另遇一次超时重试。只作排错记录，不计入独立测评，不外推线上表现。下一轮优先区分直接回复和邻近线索。

## 2026-12-26 v0.65.0 语境复核和独立实验

- `structure regression`　`node test/maintenance-check.cjs --local-only` 55 步通过，含 37 组本地回归。代码预算 23,497/23,500 行、CSS 117,146/120,000、空 catch 113/114。方法和未达标结果见[九项收尾](2026-12-26-context-closure.md)。
- `structure regression`　单次、人工、不预选。评论回复、作品、弹幕邻近各自取证，未核实的作者立场不可借邻近弹幕补全。检查确认前背景、同文不同实例、缓存、拒绝和撤销。自动仅评论不再单独发送帖子与弹幕。
- `structure regression`　`test/ai-discussion.cjs` 35 组。新增无作品边界六组在旧行为失败，修复后通过。包括无范围不预选、拒绝不回流、重绘失效和纯复述。另验逐字证据、独立表态和相同普通规则复查后的待审更新。合成 `ai-fact-integration` 5 项，其中 8 条混合来源原全数送审，现仅 1 条符合，错误协议 0 条。生命周期 10 组和提示评测 5 项通过，均未使用个人资料。
- `structure regression`　`node scripts/context-lab/check.cjs` 77 项、`fit-test.py` 6 项通过。两种本机 4B 在独立题上均观察到差分法找回更多、错送增加，不接入自动判断。实验材料全为合成。自拟试句页使用独立的中文编码器和 464 条训练样本，浏览器复算 312 条留出输入的对应栏与 Python 记录一致。检查 320 至 1280 像素，无外部请求、页面错误或会话存储写入。单文件含模型，仅留本机。公共回放 140 组、560 格。四卷盲读 248 题，分开问讨论规范和个人偏好。两份合成回执在浏览器导出及本地统计通过，未招募真人。
- `structure regression`　用脚本实际双消息录制两套 4B 对 8 条合成回复的回答，回放含误送与延期，名单始终不写。出现理由和决定互相矛盾，已将另一种解读直接列出，限制见[实验记录](../../../scripts/context-lab/README.md)。
- `structure regression`　隔离 Tampermonkey 5.5.1 运行 `tampermonkey-offline.cjs` 的 `--clean`、默认、`--legacy`。新装、0.64.1 和 0.64.0 升级、跨页撤销、快照及失败重试通过。0.64.0 本身首启有一次异常，新版及 0.64.1 首启无此异常。`userscript-upgrade.cjs` 两路均保持 5 个 GM 值，旧记录按归属分别允许和拒绝撤销。`degraded-storage.cjs` 15 项通过。隔离重组与原稿 1,268,242 字节一致。
- `structure regression`　两份独立实验副本分别以 LF、CRLF 运行 77 项均通过。语境卡不再显示空核查标签，普通事实卡仍显示引文。390 和 1280 像素下首屏可见另一解读，键盘返回正常。
- `structure regression`　`ai-screening.cjs` 的 AI-24 曾在切页后误用第 7 个请求的加载状态。延迟后页响应复现，改为首批检查同一请求体、429 → 200、5 条分析、3 条待审和一次 URL 核销。延迟复测通过，刻意改写重试体会失败。
- `blocked`　Mimosa 深度扫描 `scan-2026-12-25T22-05-00.864Z-9854b5999060` 的三份产物与 seal `7209e1270aa82130b7f1d9ecc455acd5907df579bc7f84e16311dfddadafea1c` 一致。42 条提示（15 高、27 中），比上版增加四条。三条涉及邻近弹幕的内存索引排序，无数据库调用。另一本机实验命令只允许调用者显式指定新的 JSON，独占创建。其余同上版类别。部分动态调用图未覆盖，结论仍为 `inconclusive`，未调整扫描策略或钩子。
- `blocked`　用户备考，逐站测试仍暂缓，未尝试绕过限制。实际页面、日常安装、自选服务、目标平板和线上同步未验证。以 [OB-VERIFY-001](../PLAN.md) 恢复。
