# OmniBlock 当前维护状态

更新时间：2026-12-26

## 当前版本

- 桌面 Tampermonkey 已发布 [v0.65.4](https://github.com/a2787/ub-utils/releases/tag/v0.65.4)，构建 `0.65.4-bound-endpoint`。
- 最近验证的源码快照：`4b50bd1e895e43bd1c1950738dc235ddd92193cc`（已提交版本 v0.65.4）
- 当前候选源码 SHA-256：`35dee8069f50941e978b05388ab0b431d0aae2bdd53035b20916be35fb82cba8`（UTF-8，CRLF 转 LF，保留末尾换行）
- [本版行为与回退](../changelog/v0.65.4.md) · [计划](PLAN.md) · [决策](../decisions/0005-context-review.md) · [语境实验](../../scripts/context-lab/README.md)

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

## 2026-12-26 v0.65.3 交付

- `structure regression`　`node scripts/context-lab/check.cjs` 226 项通过。发布预检与 37 组发布回归通过。GitHub master、附注标签、Release 目标在交付时均为 `783fb5d`。Release 正文核对一致。tag 与 master 两条 raw 首次通过，独立再取均 HTTP 200，1248207 字节，版本、构建和 LF 全文相符。[脚本 CI](https://github.com/a2787/ub-utils/actions/runs/51962723480) 及[事件题封存 CI](https://github.com/a2787/ub-utils/actions/runs/51957506029) 均通过。后续交接不改标签。
- `blocked`　未核实日常浏览器是否收到更新，真实页面验证仍按要求暂缓。

## 2026-12-26 逐人核对与完整分句

- `structure regression`　OB-AI-040、043。按[两人对照](../../scripts/context-lab/CONTRACT.md)锁定 16 对人工合成弹幕和旧、新脚本请求后，本机完成 64 次录制。`node scripts/context-lab/product_fresh.cjs replay` 核对四份完整答复与全部回放。两款模型的后一句找回数各从 0/6 提到 5/6。前一句从 0/4 到 2/4、4/4。错送均 0。要求不确定的后句仅明确答对 1/4、0/4。两者都漏了连续两个刷屏号召的后一句。
- `structure regression`　逐项复读 7、9 条实际建议，原文归属与理由方向满足预设。4B 第 4 对将刷屏归成围攻，5、10、15 可能把行为或骂人的词直接当成对象。Instruct 第 2、10 对的另一种解释引入了没有充分依据的背景。按预设限人工复核，不提高权限。首版草稿中无声明、否认独立、改引标题也进入建议，修正后拒绝三项。`node test/ai-discussion.cjs` 47 组通过，脚本 23498/23500 行。
- `structure regression`　`node test/userscript-assembly.cjs --isolated` LF 源码相符。`node test/userscript-upgrade.cjs` 逐版保留 5 个 GM 值。`node test/tampermonkey-offline.cjs` 首装和 0.65.2、0.65.1、0.65.0、0.64.1、0.64.0 五路升级均通过，隔离 Tampermonkey 5.5.1，最旧版自身初次启动仍有一次已知异常。另测 `node test/degraded-storage.cjs` 15 项通过、页面错误 0。`node test/maintenance-check.cjs --local-only` 55 步通过，含已封存的两模型实际候选请求与回放。详见[计划归档](plans/2026-12-26-pair-closure.md)。
- `blocked`　Mimosa scan-2026-12-26T14-07-40.314Z-498789733f1b，三份文件与封存 `8f9241492d62d8024f5f51f6ae8649294bcfe5635384a19aef65461b58f2e760` 核对相符。选中 34 个文件，读取和解析失败 0。15 高、28 中、1 低，44 个发现编号与上一轮相同。仍有覆盖缺口，结论 `inconclusive`。
- `blocked`　没有真人标注和生产站观察。脚本使用读者所选模型，不携带本机权重，不能外推上述样本的表现。

## 2026-12-26 同一个人的两件事

- `structure regression`　开发 864 次问答后，整段直读、BGE 选段再读、事先指定正确段分别命中 36、57、65 / 72，整组 0、6、11 / 18。选错段会把 32/36 条批评当取笑。用 `node scripts/context-lab/event_score.cjs --dev` 复算。[方法 CI](https://github.com/a2787/ub-utils/actions/runs/51954707888) 通过后另编 24 组，分卷机器核对指向和证据抽换，先固定[材料与调用摘要](../../scripts/context-lab/event_seal.cjs)。

- `structure regression`　OB-AI-041。[事件对照](../../scripts/context-lab/EVENTS.md)复用 72 条开发弹幕，单字、BGE、联合排序、多数法分别选对 58、63、62、66，换掉证据仍然硬选 24、36、36、30 条（共 36）。双阈值投票分别为完整时选对 29，选错 0，缺据时仍选 2。仅用于排错。四选阅读另计。
- `structure regression`　开发中先复现未拦截跨层或被替换的记录、未校验清单完整性。补正后 `node scripts/context-lab/check.cjs` 226 项中含事件 11 项，`python -B -X utf8 scripts/context-lab/event_rank_test.py` 四项通过。EVENTS.md 超限反例先失败，纳入文档门禁后通过。叙述与计划分别见 [CURRENT 归档](plans/2026-12-26-event-validation.md)与 [PLAN](PLAN.md)。
- `blocked`　预先切好的两段文字不等于自动识别音视频。独立题尚未完成评测，真实弹幕和语义有效性尚无结论。
- `structure regression`　双人弹幕[方法](https://github.com/a2787/ub-utils/actions/runs/51953114588)与[封存](https://github.com/a2787/ub-utils/actions/runs/51953456327)的 CI 通过，未更改安装脚本。

## 2026-12-26 分开核算两位弹幕作者

- `structure regression`　[eca8270](https://github.com/a2787/ub-utils/commit/eca8270f14b2b2b929b4e0d96c56fbff1eecdd5c) 的 `node scripts/context-lab/check.cjs` 215 项和 `node test/ai-context.cjs` 通过，独立 16 对按既定方法核读，先固定 [输入摘要](../../scripts/context-lab/product_seal.cjs)，尚未对新题运行推理。

- `structure regression`　OB-AI-043。两套 4B、五种问法、每种八个双人请求，共 80 次本机生成。同样的 user 消息、不同 system，逐人核对省略、主动暂缓、拦回、送审、超时与证据归属。单改格式虽消除虚构直接回复，两款仍未找回后一句。加入归属对照示例后分别找回 3/4、2/4，未多送任何人。第一条无需声明独立的校验漏洞先复现，三处反例已在隔离候选修正。同一组录制前后结果一致。核对 6000 与 6001 毫秒、改变顺序与修订。七组统计和封存反例通过。[预设和回放](../../scripts/context-lab/CONTRACT.md)
- `blocked`　尚未在新材料上检验，模型仍会解释与结论相反。未更改安装脚本。逐站、真人与自选服务的效果未核。
- `structure regression`　实验包文档与入口 `047071f` [CI](https://github.com/a2787/ub-utils/actions/runs/51949525699) 已通过。

## 2026-12-26 离线语境实验室交付

- `structure regression`　OB-AI-033、OB-REL-005。工具源码 [eb9da47](https://github.com/a2787/ub-utils/commit/eb9da476efe3ad9b0dbca8fad545419ff6d15719) 的 [CI](https://github.com/a2787/ub-utils/actions/runs/51946193775) 通过。两种换行的独立检出重建一致，`node test/context-kit.cjs` 验首页及八页通过。首次将 [ZIP](https://github.com/a2787/ub-utils/releases/download/v0.65.2/OmniBlock-Lab-v0.65.2.zip) 随 v0.65.2 提供，未变更脚本、标签或发布说明。经 GitHub 下载回本机，1336281 字节，11 文件及 10 个内部摘要逐一相符。Node 和 Python 复核通过。[精确来源与 SHA-256](../../scripts/context-lab/KIT.md)
- `blocked`　合成材料与离线录制，尚无独立读者证据、实际页面或真实评论误伤率。

## 2026-12-26 弹幕被当作直接回复的复现

- `structure regression`　OB-AI-040/043。按合成时间先后排列八对弹幕，断言请求里没有直接回复。Qwen3.5-4B 在 v0.65.2 同一版八个双消息问答中，七次把依据写成直接回复，一次空返回。整体改写候选八次均写成直接回复，后一句均无建议。用旧版纯评论请求回放两套模型，保留原提示、只校验完整分句的候选分别仍为 3/4 找回、1/4 误送和 1/4 找回、0/4 误送。
- `blocked`　这些是开发用例。是否受示例影响还需独立对照，不能等同真实提供商表现。

## 2026-12-26 交付前离线验收

- `structure regression`　OB-AI-033/036/038。固定回放首版通过，带本机模型的页在首条试句失败。定位到切换录制的下拉框与嵌入权重同名。新增冲突断言先失败，改名后 `context-timeline --local` 核验 192 个输入、336 个视图、1008 个分数。13 个与独立计算相差 0.00001，双阈值选择全部相同。自拟页含本机权重，不公开。
- `structure regression`　`node scripts/context-lab/check.cjs` 208 项通过。`node test/ai-context.cjs` 已核固定页 48 组 1008 排列、2016 次模型对照及两种首页各 15 种宽度。`verify_kit_test.py` 13 项、维护与发布模拟、代码健康和两种换行文档检查通过。公开 ZIP 单独构建核对。
- `structure regression`　OB-AI-040。第一版改写整段提示的隔离候选在原 8 条合成评论上，4B 找回仍 3/4，误送从 1/4 增至 3/4，Instruct 找回从 1/4 至 2/4，误送从 0/4 至 1/4。含模型结论与理由自相矛盾。暂不采用这个提示。后续须将分句校验与问法变化分开测。

## 2026-12-26 单条复核的隔离样机

- `structure regression`　OB-MAINT-010 / OB-AI-042。整页模式能发送多条同页内容。原候选缺单条入口。合并重复处理后少 98 行，前后均通过 13 组提示词和 3 组加载对照。仅在独立副本加单条入口。先后复现切换服务或移除按钮后仍可发送、隐藏后迟到结果可能重开审核。修正后合成夹具 30/30，覆盖本机查找、选择、三种桥接格式、撤销、过期、请求失败和关窗。已取得 16 条合成发言的单条请求供本机对照。
- `blocked`　这里未变更仓库安装脚本，尚无读者或生产页面证据。不能据此判断真实语义或站点可用性。

## 2026-12-26 作者表态的隔离复现

- `structure regression`　OB-AI-040。v0.65.2 会接受从“我不参加”里只摘“参加”、从“我没说请停止”只摘“请停止”、拿前一条号召给本人“哈哈”作依据等 6 个合成返回，分别产生 1 个未选建议，名单未写入。第一份候选还会漏过“我也去！？”和“请停止？我什么时候这么说过？”等例子。补强摘录完整性后，隔离候选通过 44 组讨论夹具。尚未替换安装源码，不能据此认为模型已读懂语义。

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
