# OmniBlock 当前维护状态

更新时间：2026-12-27

## 当前版本

- 桌面 Tampermonkey 已发布 [v0.65.4](https://github.com/a2787/ub-utils/releases/tag/v0.65.4)，构建 `0.65.4-bound-endpoint`。
- 最近验证的源码快照：`4b50bd1e895e43bd1c1950738dc235ddd92193cc`（已提交版本 v0.65.4）
- 当前候选源码 SHA-256：`35dee8069f50941e978b05388ab0b431d0aae2bdd53035b20916be35fb82cba8`（UTF-8，CRLF 转 LF，保留末尾换行）
- [本版行为与回退](../changelog/v0.65.4.md) · [计划](PLAN.md) · [决策](../decisions/0005-context-review.md) · [语境实验](../../scripts/context-lab/README.md)

## 2026-12-27 同人换事独立题

- `structure regression`　OB-AI-041。先固定[方法](../../scripts/context-lab/EVENTS.md)与[材料](https://github.com/a2787/ub-utils/commit/0dd52fe310eb3f7ba136cf6155a75763833bbcd9)，再录制 288 个排序组合、2688 次四选。用 `node scripts/context-lab/event_score.cjs` 复算，逐条复核与按组重抽一致。新录制加入后 `node scripts/context-lab/check.cjs` 226 项和 `python -B -X utf8 scripts/context-lab/event_rank_test.py` 四项通过。
- `structure regression`　两事分段，BGE 选对 44/48，4B 读法较整段从 28 到 39，整组 0 到 6/12。两事同段，选对 42，读准从 24 到 21，整组仍为 0。多数法加拒选在抽换后仍选 24 和 25 次，两层均未通过缺失门槛。停止扩用，不能据此处罚。上一版文档 [CI](https://github.com/a2787/ub-utils/actions/runs/51970860806) 成功。
- `blocked`　人工合成材料，未测真人、音视频或实际页面。保留[旧版验收与原计划](plans/2026-12-27-context-delivery.md)。

## 2026-12-26 v0.65.4 交付

- `structure regression`　预检与 37 组发布回归通过。GitHub master、附注标签和 Release 目标交付时均为 `4b50bd1`，正文一致。tag 与 master 两条 raw 首次核对通过，再取均为 HTTP 200，1249392 字节，版本、构建和 LF 全文与本地一致。[脚本 CI](https://github.com/a2787/ub-utils/actions/runs/51969740289)通过。后续交接不改标签。
- `blocked`　日常使用者是否收到更新未知。v0.65.3 或更早版本须暂停 AI，更新、刷新并核对地址后再输入一次本机 Key。

## 2026-12-26 本机 Key 和请求地址

- `structure regression`　OB-AI-045。在 v0.65.3 上用人工合成值复现换主机、端口、路径和重试时的旧值复用。本机核查桩也收到了模型鉴权头。MV3 另复现了换址留空自动沿用、初次设置生成空提示词和反馈、主设置损坏时仍覆盖。没有访问用户实际凭据。
- `structure regression`　`node test/ai-endpoint.cjs`、`ai-fact-integration` 6 项、`userscript-product`、`ai-bridge`、`ai-screening`、`rule-samples` 通过。扩展用 Playwright 自带 Chromium 和 `OMNIBLOCK_TEST_HEADLESS=1` 跑 `node test/product-extension.cjs` 六项通过，含真实扩展 worker 到本机桩的两次独立请求。扩展未发布。
- `structure regression`　`node test/userscript-upgrade.cjs` 覆盖六个旧版，升级时六个 GM 值保持，重新设置的假值在降级后也不可用。Tampermonkey 5.5.1 隔离首装、从 0.65.3 至 0.64.0 六路升级通过，首装和 0.65.3 另测重新输入、换址拒绝与切回。0.64.0 自身首启一次已知异常。
- `structure regression`　补了普通设置导入、跨页通知迟到、未保存地址、设备值无法读回的反例。失配时手动分析不消耗单次选择，拒绝的重试不计用量。`node test/maintenance-check.cjs --local-only` 55 步通过，脚本重组一致，代码健康 23493 行，扩展降级存储 15 项通过。
- `blocked`　Mimosa `scan-2026-12-26T15-15-14.675Z-b71f1e4e1d8d` 的三份文件摘要与封存 `7f6f39f93a1cfa8eb156068d97f557d3845a8c46934184950007f72473111bd5` 对应。34 文件，读取和解析失败 0，15 高、195 中、1 低，结论 `inconclusive`。旧 44 个编号仍在。新增 167 条均为 advisory、verdictEffect none，同指被忽略的历史测试产物，提示 MongoDB 排序。对应行无该调用，附近是数组排序，未发现 MongoDB 依赖。未改扫描策略或归类为风险消失。
- `blocked`　只在合成环境核对。旧页面仍可能运行未改代码。未观察日常安装、真实站点、真实凭据或实际提供商，不能由上述复现推断发生过外泄。操作和回退见[版本说明](../changelog/v0.65.4.md)。

## 2026-12-26 同一个人的两件事

- `structure regression`　开发 864 次问答后，整段直读、BGE 选段再读、事先指定正确段分别命中 36、57、65 / 72，整组 0、6、11 / 18。选错段会把 32/36 条批评当取笑。用 `node scripts/context-lab/event_score.cjs --dev` 复算。[方法 CI](https://github.com/a2787/ub-utils/actions/runs/51954707888) 通过后另编 24 组，分卷机器核对指向和证据抽换，先固定[材料与调用摘要](../../scripts/context-lab/event_seal.cjs)。

- `structure regression`　OB-AI-041。[事件对照](../../scripts/context-lab/EVENTS.md)复用 72 条开发弹幕，单字、BGE、联合排序、多数法分别选对 58、63、62、66，换掉证据仍然硬选 24、36、36、30 条（共 36）。双阈值投票分别为完整时选对 29，选错 0，缺据时仍选 2。仅用于排错。四选阅读另计。
- `structure regression`　开发中先复现未拦截跨层或被替换的记录、未校验清单完整性。补正后 `node scripts/context-lab/check.cjs` 226 项中含事件 11 项，`python -B -X utf8 scripts/context-lab/event_rank_test.py` 四项通过。EVENTS.md 超限反例先失败，纳入文档门禁后通过。叙述与计划分别见 [CURRENT 归档](plans/2026-12-26-event-validation.md)与 [PLAN](PLAN.md)。
- `blocked`　预先切好的两段文字不等于自动识别音视频。独立题尚未完成评测，真实弹幕和语义有效性尚无结论。
- `structure regression`　双人弹幕[方法](https://github.com/a2787/ub-utils/actions/runs/51953114588)与[封存](https://github.com/a2787/ub-utils/actions/runs/51953456327)的 CI 通过，未更改安装脚本。

## 2026-12-26 单条复核的隔离样机

- `structure regression`　OB-MAINT-010 / OB-AI-042。整页模式能发送多条同页内容。原候选缺单条入口。合并重复处理后少 98 行，前后均通过 13 组提示词和 3 组加载对照。仅在独立副本加单条入口。先后复现切换服务或移除按钮后仍可发送、隐藏后迟到结果可能重开审核。修正后合成夹具 30/30，覆盖本机查找、选择、三种桥接格式、撤销、过期、请求失败和关窗。已取得 16 条合成发言的单条请求供本机对照。
- `blocked`　这里未变更仓库安装脚本，尚无读者或生产页面证据。不能据此判断真实语义或站点可用性。

## 2026-12-26 反话、复读与时间线验收

六节详细记录已转入[只读归档](plans/2026-12-26-event-validation.md)，保留两模型的换事、误并、过度选择和缺证据结果。后续独立材料见[事件对照](../../scripts/context-lab/EVENTS.md)。

## 2026-12-26 弹幕、试写及排序验收

- `structure regression`　[027 至 031 原始验收记录](plans/2026-12-26-reading-validation.md)保留合成弹幕、试写、排序与封包核验。029 的 4B 有 157 条找对人，其中仍判错 90 条。031 语义排序在 144 个位置中比单字多命中 13 个，其中 12 个来自帖子，弹幕仅多 1 个。举例后重排的区间含零。
- `blocked`　无真实个人偏好或真实站点效果证据。

## 2026-12-26 前两版语境复核

- `structure regression`　[原始交付记录](plans/2026-12-26-first-reviews.md)保留 v0.65.0 和 v0.65.1 的发布、隔离升级与未完成项，包括首版讨论审核、双消息录制、普通回复误送、临时反馈和作用域撤销。两版公开交付时的 CI 均成功。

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
