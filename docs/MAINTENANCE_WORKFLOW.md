# OmniBlock 标准维护流程

这是本项目唯一的详细维护流程。每次 AI 接手、修改、验证或发布，都按本文件执行；如果流程本身需要变化，
必须同时更新 `AGENTS.md`、`docs/KNOWLEDGE_TREE.md` 和本文件，并在当前维护台账写明原因。

## 0. 接手与边界确认

先读 `AGENTS.md`、`docs/KNOWLEDGE_TREE.md`、本文件、`docs/maintenance/CURRENT.md`、`docs/maintenance/PLAN.md`
和 `docs/architecture/ARCHITECTURE.md`，再读与任务直接相关的
README 段落、源码和测试。执行 `git status --short`，把已有脏改动视为用户资产；不覆盖、不回退、不暂存无关改动。

先写出本轮范围：受影响的平台、用户可见行为、是否涉及存储/身份/网络/发布、需要的验证等级，以及明确不做的事项。
需求不清时先给出最合理的范围和风险；只有会改变任务边界、需要新权限或触碰红线时才暂停请求决定。
在 `PLAN.md` 选择或创建一个 `OB-*` 项，补齐范围、非目标、依赖、验收、证据和下一步。
较大改动先说明方案、风险和回滚点。按第 2 节执行已有授权，涉及红线或范围变化时另行确认。

计划状态由 `proposed → approved → in_progress → verified` 组成，验证受阻时转为 `blocked`，暂缓时转为 `deferred`，
被新决定替代时转为 `superseded`。状态不能跳过证据直接写成 `verified`。

## 1. 复现与证据基线

修复前先用聚焦测试、人工合成夹具或只读真实探针复现。不能复现时记录原因，不得直接把推测当根因。
每个缺陷至少新增或更新一个回归断言；条件允许时，断言应在旧行为上失败，证明它确实锁住了本次缺陷。

三类证据必须分开写：

- **`real-site verified`**：生产网站浏览器中实际观察到的结果，必须写日期、脱敏页面形式、登录状态和确切结果。
- **`structure regression`**：本地夹具或已捕获 DOM 契约通过，只证明代码路径，不证明线上结构仍未变化。
- **`blocked`**：登录、验证码、限流、导航竞态或数据不可用导致无法验证，必须写明原因，不能改写成通过。

探针只读：可以导航、滚动、展开、悬停、暂停播放和点击脚本自身 UI；不得点击平台举报、官方拉黑、关注、发帖等
写入控件，不读取或导出 Cookie。登录态探针只在用户对本轮明确授权后执行，凭证由用户本人输入，探针使用内存测试存储。

## 2. 设计与实施顺序

按“最小范围、明确边界、可逆状态、失败关闭”的顺序实施：

用户已经明确授权且范围清楚的本地、可回滚实现，在完成分析和活动计划后直接进入实施；
计划、测试和安全门禁仍然必须执行，但不把“等待用户确认方案”当成额外授权。只有删除或
覆盖重要数据、密钥/`.env`、数据库迁移、系统配置、git 历史、公开发布、平台写入、真实
外部副作用或任务范围扩大时暂停请求方向。

1. 先确认身份键可靠性；无法可靠解析身份时，不提供可执行拉黑入口。
2. 先处理生命周期、观察范围和调度，再处理平台特例；避免用更高频轮询掩盖结构问题。
3. 对观察器、定时器、缓存、日志和 DOM 引用设上限；页面隐藏时暂停非必要工作，恢复时补同步。
4. 平台只对齐用户能力，不套用另一平台的选择器、层级或事件路径；新增选择器先由真实结构捕获确认。
5. 保持运行锁、GM 存储启动栅栏、用户脚本 document-start 顺序和跨页面状态边界。
6. 代码改动完成后主动运行受影响的测试和 `node --check omniblock.user.js`；不要注释错误或增加绕过标记。
7. 涉及架构边界、信任边界、数据格式或长期维护方式时，用一个短 ADR 记录一个决定；旧 ADR 不改写。
8. AI 屏蔽闭环必须保持“候选—人工确认—本地可撤销执行”：未核查事实延后而非判假，hash-only 不得猜成 UID，后台增强必须受隐藏/换路由/停用/运行时取消约束；外部检索另立计划并先过来源、隐私、缓存、回退、成本和离线评测门槛。

## 3. “注意更新”同步协议

“注意更新”是每轮的强制动作，不是发布前可选整理。修改结束、验证结束、发布结束各检查一次：

| 发生变化 | 必须更新 |
|---|---|
| 用户看到的入口、文案、范围、默认值或限制 | `README.md`、当前版本 changelog |
| 测试命令、通过/失败数字、真实站点、限制或下一步 | `docs/maintenance/CURRENT.md` |
| 维护规则、安全边界、发布门禁、文档路由 | `AGENTS.md`、`docs/KNOWLEDGE_TREE.md`、本文件 |
| 版本号、构建标识、源码快照、提交、tag、Release、raw 更新出口 | 当前 changelog、`CURRENT.md`、发布回写 |
| 计划状态、依赖、验收或架构决策 | `PLAN.md`、`ARCHITECTURE.md`、必要时 ADR |
| 文件移动、拆分、合并、归档 | 所有入口索引、相对链接、大小门禁 |

更新后用搜索检查旧状态残留，例如旧版本号、旧的“未发布/已发布”、过时命令和已经移动的路径；
不能只更新一份文档。历史事实只能追加或移动到归档，不得通过回写旧条目制造“从未发生过”的新叙述。

## 4. 文档大小与知识树治理

活动文档使用 UTF-8 字节预算：`AGENTS.md` 16 KiB、知识树 12 KiB、流程 24 KiB、当前状态 24 KiB、
根维护入口 16 KiB、根 changelog 24 KiB、单版本条目 24 KiB、README 20 KiB、`docs/usage/PLATFORMS.md` 17 KiB、`docs/usage/AI-AND-SYNC.md` 16 KiB。`node test/docs-check.cjs`
负责自动检查这些边界和入口一致性。语境实验的 [README](../scripts/context-lab/README.md) 16 KiB，
[PROTOCOL](../scripts/context-lab/PROTOCOL.md) 8 KiB，[REPRESENTATION](../scripts/context-lab/REPRESENTATION.md) 12 KiB，[BLIND](../scripts/context-lab/BLIND.md) 8 KiB，
[DANMAKU](../scripts/context-lab/DANMAKU.md) 与 [TARGET](../scripts/context-lab/TARGET.md) 各 12 KiB，[STUDIO](../scripts/context-lab/STUDIO.md) 8 KiB，[READING](../scripts/context-lab/READING.md)、[PRAGMATICS](../scripts/context-lab/PRAGMATICS.md)、[TIMELINE](../scripts/context-lab/TIMELINE.md) 各 12 KiB，[KIT](../scripts/context-lab/KIT.md) 8 KiB。
候选 SHA-256 按 userscript 的 UTF-8 内容计算，仅将 CRLF 转成 LF。单独的 CR、尾空格和文件末尾换行都保留。
这是跨平台源码比较规则。真实浏览器、下载或工作区的原始文件哈希须注明来源和行尾，历史原值不改。
活动计划 24 KiB、架构正文 24 KiB、单个 ADR 12 KiB。收尾示例见[语境复核](maintenance/plans/2026-12-26-context-closure.md)和[试写与排序](maintenance/plans/2026-12-26-reading-closure.md)，保留未达标结论和原验收范围。按实验追溯见[弹幕、试写与排序](maintenance/plans/2026-12-26-reading-validation.md)。按版本追溯见[11 月三版](maintenance/plans/2026-12-26-november-validation.md)。按日期收纳交付前证据见 [v0.64.1 验证归档](maintenance/plans/2026-12-26-v0641-validation.md)。

达到预算的处理顺序：

1. 删除重复说明，保留一个权威来源，其他位置只放链接和一句摘要。
2. 按“当前状态 / 流程规则 / 用户行为 / 版本条目 / 平台历史”拆分。
3. 为新文件命名、加标题和更新时间，立刻更新 `KNOWLEDGE_TREE.md`、根索引和相邻链接。
4. 原始历史内容移动到只读归档，不在归档中追加最新状态；需要纠正历史时新增小型更正条目。
5. 重组后运行 docs check、链接检查、隐私门禁和 `git diff --check`。

AI 每轮默认只读活动节点和任务相关节点；不要因为“可能有用”加载整份历史归档。任何新建文档都必须说明用途、
所有者、更新触发条件、大小预算和归档方式，避免再次形成无人维护的长篇流水账。

## 5. 验证矩阵

最低通用门禁：

```powershell
node --check omniblock.user.js
node test/docs-check.cjs
node test/run.cjs
git diff --check
```

### 最低验证矩阵（全仓唯一权威来源）

每次代码改动都必须运行 `node --check omniblock.user.js` 和 `git diff --check`，
每次文档/规则/知识树改动都必须运行 `node test/docs-check.cjs` 和 `git diff --check`，
再按下表运行受影响的检查。

| 改动范围 | 必跑检查 |
|---|---|
| 文档、规则、知识树、计划、架构或版本说明 | `node test/docs-check.cjs` |
| 代码健康（空 catch / 文件体积 / CSS 体积） | `node test/code-health.cjs` |
| 通用 UI、存储、设置、Shadow DOM 遍历 | `node test/run.cjs` |
| 名单、备份、跨页与撤销 | `node test/state.cjs`、`node test/recent-actions.cjs`、`node test/ui-settings.cjs`、`node test/userscript-product.cjs`。扩展桥及空态保护另跑 `node test/degraded-storage.cjs`（生成开发扩展，使用独立目录） |
| AI 确认与本页撤销 | `node test/ai-context.cjs` 包含 `test/ai-scoped-undo.cjs` 的分段、各入口和跨分 P 回放，混合确认、UID 补充前后与迟到结果另见 `node test/ai-screening.cjs`。核对临时记录既不改变全局历史，也不会自动写入正反馈和样本 |
| AI 判断、生命周期及同步 | `node test/maintenance-check.cjs --local-only`，其中 `ai-auto-gate` 包含 `ai-lifecycle`。真实模型、设备或服务另行验收 |
| 中文语境实验 | `node scripts/context-lab/check.cjs`，无模型与网络依赖。变更模型、题库或方法先在对应预设锁定，再按实验 README 另存新记录。弹幕推断和联合编码另跑 DANMAKU 中的 Python 测试。对象定位另按 TARGET 验证选段、重排及独立判断。不能调好留出题再声称独立验收 |
| 语境回放、实验提示、盲读及本机分类 | `node test/ai-context.cjs` 含本机录制和离线页面。改动分类训练时加 `python -B -X utf8 scripts/context-lab/fit-test.py`。发布附件前用 `node test/context-replay.cjs <回放文件>`、`node test/context-blind.cjs <盲读文件>` 核实字节、控件、无网络和盲读导出。弹幕实验另用 `node test/context-danmaku.cjs <弹幕回放文件>` 逐条核对四种方法与筛选，测试保持离线。只用合成回执，不公开私有试句、真人回执和权重 |
| 离线对象定位工具 | `node test/context-studio.cjs` 覆盖回放和隔离编辑。按 STUDIO 核实真实模型、关闭、取消、PID、端口及页面请求，合成录制与用户试写严格分开 |
| 反话与批评 | 按 PRAGMATICS 冻结题目和判据，核对换序、独立校准、遮盖与错配。不得用留出分布纠偏或混算视图 |
| 弹幕时间线与离线包 | 按 TIMELINE 核对换序、缺失与拒选。按 KIT 校验清单、摘要、离线导航及盲读独立性。公开包不带命令、权重和私人输入 |
| 个人阅读排序 | 按 READING 核对合成题、固定页、浏览器与本机模型的一致性。反馈例子不参与余下内容的计分。禁止将排序解释为违规结论 |
| 维护与发布工具 | `node test/maintenance-gates.cjs`、`node test/release-verification.cjs`，两者用模拟进程验证分支与退出码 |
| B 站评论、快捷拉黑、批量拉黑或弹幕 | `node test/quickblock.cjs` 和 `node test/real-bilibili-probe.cjs --verify-local`；改动弹幕入口时加 `--verify-danmaku-tool --verify-floating-danmaku` |
| 微博、知乎、贴吧、X 或抖音适配器 | `node test/adapters.cjs` 和 `node test/real-platform-probe.cjs <platform> --verify-local` |
| 当前专用 Chrome 登录态读取 | `node test/maintenance-check.cjs --dedicated-only`（自动同步扩展后运行专用探针） |
| 用户可见版本发布 | 所有受影响行，加上 userscript 头部版本号检查 |

真实站点探针默认使用隔离、只读、未登录会话：不得发帖、举报、关注、触发官方拉黑，
也不得导出 Cookie。可以移动鼠标、滚动、暂停播放和点击脚本自身的 UI，但不得点击平台的
举报、拉黑、关注等写入控件。真实探针失败是需要记录的证据，不是降低测试标准的理由。
默认隔离探针与专用 profile 探针是两条不同证据链；前者不能代替后者，也不能用前者的
登录页/验证码结果推断用户专用浏览器不可用。
`node test/maintenance-check.cjs` 的平台真站部分使用隔离未登录会话；当前任务若已得到用户对专用 profile 的
登录态只读授权，使用 `--dedicated-only`，命令会先构建并同步开发扩展，再由同一专用 CDP 读取六平台实际页面。
需要匿名对照时使用 `--dedicated`，它会额外保留隔离探针结果；两条证据必须分开记录，隔离会话的登录页/验证码
不再代替专用浏览器结论。默认运行真实探针并记录阻断。用户明确暂缓时只运行本地模式，记录
`blocked`、未验证内容和恢复条件。不要绕开专注限制，不把本地结果升级为线上结论。

### 维护者验证细节与命令清单（2026-11-23 自 README 拆入）

- **确认当前页面确实运行了新代码**：从 v0.30.0 起，设置面板顶部和右下角齿轮都显示「运行版本」与「构建」；
  齿轮还带有 `data-ob-version`、`data-ob-build`、`data-ob-runtime` 三个机器可读属性。维护修复时需要让当前
  浏览器页面报告的版本和构建都与本轮源码一致，再观察平台行为；只看到 Tampermonkey 的「已是最新」不代表
  工作区里尚未发布的修改已经安装。用户脚本不能在运行时替换自身，「检查更新」发现候选版本后仍需在
  Tampermonkey 安装页点一次「更新/安装」，然后刷新原平台页面；若页面齿轮的构建标识没有变化，先不要继续
  判断修复结果，把当前页面留在原处即可。
- **实际交付物始终是 Tampermonkey userscript**。人工合成页面的产品回归使用 `node test/userscript-product.cjs`，
  它覆盖 390px 触控布局、AI API 直连、Key 边界和账户同步密文边界；这类结果只记为 `structure regression`。
  真实网站验证仍须使用本轮指定的浏览器会话和只读探针；登录、验证码、网络或设备不可用时记为 `blocked`，
  不能由夹具代替。目标平板需要用户在 Edge 中实际安装 Tampermonkey 并导入脚本；维护者不能用桌面浏览器夹具
  代替这一步。用户安装后应先确认右下角齿轮显示当前版本和构建，再做只读页面和触控检查。当前公开版本与
  更新出口状态以 `docs/maintenance/CURRENT.md` 和版本 changelog 为准。
- CI 矩阵还包含 `ai-auto-gate`、`ai-batch`、`ai-bridge`、`ai-context`、`ai-eval`、`ai-fact-integration`、`ai-retrieval` 这 7 个 2026-11-23 本地 headless 通过的 AI 套件；`gateway-smoke` 需要 Docker Linux 引擎，未运行时记 `blocked`，不加入标准 push。
- 纯本地入口为 `node test/maintenance-check.cjs --local-only`。它执行静态、文档、隐私和差异检查，
  按 `scripts/local-regressions.cjs` 运行 CI 的 34 组，追加撤销、维护和发布三组回归、内容发现夹具及探针分类自检。
  `run` 与 `quickblock` 使用 `--no-artifacts`。不发现线上目标，不启动专用会话，不同步开发扩展。
  无参数模式会额外访问 B站、抖音和微博。未知或冲突模式直接退出。
- 涉及跨版本数据兼容时，另跑 `node test/userscript-upgrade.cjs`。它读取本地 v0.65.1、v0.65.0、v0.64.1、v0.64.0 公开提交，
  用合成数据核对升级、五个 GM 键和重载后撤销，不访问用户配置。浅克隆若缺相应提交，应明确记录此项缺口。
- 独立安装验收使用 `node test/tampermonkey-offline.cjs`。显式指定已解包的 Tampermonkey 程序目录和已安装的
  Playwright Chromium。用环境变量 `OMNIBLOCK_TM_EXTENSION` 指向 5.5.1 程序文件夹。先加 `--clean` 测首装，
  升级用无参数 v0.65.1、`--discussion` v0.65.0、`--previous` v0.64.1、`--legacy` v0.64.0。
  只在独立临时配置加载，网络隔离、人工合成页面，不能当作生产网站或日常安装证据。
- 单文件组织试验用 `node test/userscript-assembly.cjs --isolated`，核对独立目录重组的字节、元数据和声明顺序。
- 仓库中遗留的 `extension/`、`test/dev-extension.cjs` 和 `dedicated-browser-probe` 只是上一轮 MV3 方向的
  维护/实验产物，当前不属于用户安装路径，也不计入平板验收。它们暂不删除，避免覆盖工作区中尚未单独确认的
  文件；如果未来要保留，只能作为历史兼容夹具维护。
- 登录态验证前由用户本人在专用 profile 完成登录；探针只控制自己创建的临时标签页，名单写入使用内存 stub，
  不会读取 Cookie 或点击微博举报、官方拉黑、关注、发帖等平台写入控件。公开隔离探针可直接注入工作区
  userscript，目标设备的安装与触控仍须由用户在 Edge + Tampermonkey 中单独验证。同一文档内若因调试重放再次
  执行源码，当前运行锁会忽略重复实例，避免扫描器、观察器、定时器和设置入口叠加；源码发生变化仍需刷新或
  打开新文档后再验证。真实探针默认从平台公开入口页自动发现只读目标（`test/discover.cjs`），所以仓库里不
  保存任何具体验证页标识；需要指定页面时仍可加 `--url=`。

可重复运行的检查：

```powershell
node test/maintenance-check.cjs --local-only  # 纯本地，不访问真实站点
node test/maintenance-check.cjs    # 包含隔离真站探针
node test/code-health.cjs          # 代码健康门禁：空 catch / 文件行数 / CSS 体积基线
node test/userscript-product.cjs      # userscript 390px 触控、AI 直连和账户同步产品回归
node test/sync.cjs                    # 浏览器/Node 同步协议、合并、CAS、离线回归
node test/sync-server.cjs             # 独立 Python 同步服务本地 health/auth/CAS 回归
node test/weibo-replay.cjs         # 微博虚拟列表回放/压力回归；可用 --git-ref= 复核旧版失败
node test/comment-manager.cjs      # 三平台统一评论管理器、作者去重、搜索、多选和楼操作回归
node test/work-block.cjs           # 三平台作品作用域、作者/评论/子评论/弹幕、一次事务与撤销回归
node test/run.cjs                 # 基础 Shadow DOM / 设置回归
node test/state.cjs               # 状态可逆、身份规范化、导入安全与入口开关回归
node test/quickblock.cjs          # B站楼中楼、弹幕分组、列表分段、浮动弹幕坐标命中、UID 候选、批量范围面板、PAKKU 与 XHR 回归
node test/adapters.cjs            # 微博/知乎/贴吧/X/抖音身份契约、抖音弹幕与评论管理器结构回归
node test/douyin.cjs              # 抖音推荐流节点复用、无限上限与延迟守卫回归
node test/danmaku-auto.cjs       # B站/抖音关键词正则自动弹幕规则与 PAKKU 共存结构回归
node test/content-ai.cjs         # B站/抖音关键词优先级、评论延迟 AI、微博/知乎评论 AI 入口回归
node test/content-coverage.cjs   # 六平台作者/作品/评论/帖子语义读取与操作文案隔离回归
node test/ai-screening.cjs       # B站 AI 规则、直连、脱敏请求和人工审核回归
node test/ai-platforms.cjs       # 抖音评论/弹幕 AI 采集、会话隔离和请求去重回归
node test/ai-watchdog.cjs        # GM/XHR 无回调时有限超时回归
node test/ai-bridge.cjs          # 历史扩展桥接兼容性降级快速失败回归
node test/probe-hygiene.cjs      # 真实探针 document-start 注入清理回归
node test/real-bilibili-probe.cjs --verify-local --verify-danmaku-tool --verify-floating-danmaku --verify-auto-danmaku
node test/real-bilibili-probe.cjs --verify-ai-background # 真实 B站 DOM + 隔离 provider mock，验证确认后立即关闭与后台完成提示
node test/real-douyin-probe.cjs --current --verify-auto-danmaku --duration=90 # 专用 Chrome 登录态只读探针
node test/real-platform-probe.cjs douyin --verify-local # 抖音隔离真实页只读探针；验证码时如实返回 blocked
node test/real-platform-probe.cjs weibo --verify-local   # 自动发现真实详情页并验证评论/楼中楼
node test/real-platform-probe.cjs <platform>             # 其余平台隔离真实页只读探针
node test/installed-browser-probe.cjs --url=https://www.bilibili.com/... # 新页面无注入核对
```

### 扫描噪声与 git 门禁治理（2026-10-27 起）

Mimosa 对 `omniblock.user.js` 的静态扫描存在已知按设计告警（userscript 跨域请求能力等），基线在
`.mimosa/security-policy.json`（threatModel.exclusions）与 `docs/changelog/v0.58.0.md` 的逐条分诊中维护，
不在每轮重复争论：

1. 修改 `omniblock.user.js` 后、提交前，用 MCP `security_scan_start` 跑一次封存深度扫描，并在当轮交接记录结论。
2. git 门禁再次阻断于已分诊的同族告警时，先补记一次封存扫描证据再重试提交；不得静默绕过钩子，卸载或恢复钩子
   必须在 `docs/maintenance/CURRENT.md` 留痕。原记录见 [OB-MAINT-003 归档](maintenance/plans/2026-10-30-current-dated-archive.md)，
   其中的工具版本与钩子状态只适用于归档日期。提交前若无 `security_scan_start`，标记 `blocked`，单独保留待验项。
3. 门禁内置扫描器对约 1MB 单文件可能 ETIMEDOUT（证据：`.mimosa/finding-ledger/v1/events/*` 的
   `scanner_failed…ETIMEDOUT`、`runStatus: inconclusive`）；此时结论如实记 inconclusive/blocked，不得写成通过。

## 6. 发布与关闭

只有当前任务上下文中的明确授权且发布边界满足时才公开发布；历史授权不自动继承。发布前：提升 userscript `@version`，同步 `RUNTIME_BUILD`、README、
当前版本 changelog 和 CURRENT；运行完整矩阵、真实探针、docs check、隐私门禁和暂存差异审阅；只暂存明确路径。

发布顺序：

1. `git commit`，提交信息写明用户可见结果和平台。
2. `git push origin <branch>`。
3. 创建与 `@version` 一致的 `vX.Y.Z` tag 并推送，不覆盖既有 tag。
4. 创建同 tag 的 GitHub Release，说明中区分三类证据和剩余限制。
5. 只读核对远端分支、tag、Release URL 和 raw master 版本/构建。
6. 在 `docs/maintenance/CURRENT.md` 追加发布回写；若需要提交回写，明确说明它不改变功能 tag。

通用发布工具 `node scripts/release.cjs --dry-run` 要求 userscript 已提交，会只读核对 Git 和 GitHub。
仅在当前轮已获发布授权及人工门禁完成时使用 `--publish --confirm-manual-gates`。工具不代提交。
冲突参数、目标源码不一致或缺少必跑脚本时停止。发布后并行核对 tag 与 master 实际更新地址，
各自比较版本、构建和 LF 全文，最多 6 次，每次超时 10 秒，间隔 15 秒。退出码 3 表示已发布但读回仍有缺口。
先回读分支、tag、Release 与两个地址，再决定后续动作，禁止覆盖既有发布或重复创建。

关闭时报告：改动范围、文件、测试命令与结果、证据标签、限制、版本/提交/tag/Release、工作区状态和下一项最有价值的验证。
如果存在 `blocked`，报告阻断原因和恢复动作，不发送“全部完成”式模糊结论。

## 7. 交接模板

```text
### YYYY-MM-DD - 版本/工作区 - 范围
范围：<本轮要解决什么，不做什么>
改动：<文件与用户可见结果>
证据：<real-site verified / structure regression / blocked，附脱敏 URL 与状态>
检查：<命令与结果>
限制：<精确的剩余风险>
发布：<未提交 | 提交 | 已推送分支 | tag/Release>
下一步验证：<一项最有价值且可执行的动作>
文档更新：<更新了哪些入口/条目，是否触发拆分>
```
