# 2026 年 11 月桌面脚本的验证记录

只读归档。2026-12-26 由维护者从 [CURRENT](../CURRENT.md) 移入三节日期记录，除相对路径外保留当时原文。仅用于追溯 v0.63.3 至 v0.64.0，包含当时的局限、历史措辞及真实页面观察。当前状态、用户已暂缓的访问和恢复条件分别见 [CURRENT](../CURRENT.md) 与 [PLAN](../PLAN.md)。不在本页追加。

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
- `structure regression`：完整 24 脚本矩阵 23 通过——`test/run.cjs` 20/20（E/E2/E3/E4/E5 全过）、`test/state.cjs` 9/9、`test/userscript-product.cjs` 7/7、`test/adapters.cjs` 28/28、`test/quickblock.cjs` 38/38、`test/degraded-storage.cjs` 15/15（确认存储层未被 UI 改动影响）。本轮无真实站点验证（仅本地夹具）。详见 [v0.63.4 完整条目](../../changelog/v0.63.4.md)。

## 2026-11-18 v0.63.3 数据层空态覆盖拒绝（已公开发布）

- 改动：`Store.persist()` 新增数据层空态覆盖拒绝——内存身份键数归零、上次成功落盘仍有真实名单时，除 5 类显式动作（`remove-person`/`remove-identities`/`import`/`restore`/`undo-identity-link`）外一律拒写；新增 `countIdentityKeys`、`isDefaultState`、`EXPLICIT_EMPTY_REASONS` 白名单、`lastPersistedIdentityCount` 基线、`emptyOverwriteRefusals` 指标。补 v0.63.2 缺口：其 degraded 闸门为一次性布尔、永不重算，"桥接健康+内存空态"仍可能覆盖真实名单。
- `structure regression`：`test/degraded-storage.cjs` 新增 C-1/C-2a/C-2b/C-3/C-2c，15/15（C-1 唯一旧代码必失败（旧代码把磁盘 2 个身份清成 0）；C-2c 在无闸门旧代码上靠 `undefined===undefined` 通过，锁定"闸门已加、undo 回调漏配白名单 reason"半成品态，防本轮不完整实现误伤合法撤销，均留证）；`test/run.cjs` 20/20；`node --check`、`git diff --check` 通过。**本轮无真实站点验证**。
- 限制：未改 degraded 状态机；纯 Tampermonkey 路径仍无层 2 兜底；新拒绝计入 `persistMetrics.failures` 并置 `lastOk=false`，面板通用写入失败提示覆盖该错误码（未定制文案）；其余 8 个测试脚本 pageerror 判定本轮已修（见下方摘要）。
- 已知限制（有意取舍）：`sync-merge` 的 reason 不在白名单，远端下发空名单（他设备删光所有人）时本机拒写，合法跨设备清空无法经同步完成；宁可拦一次合法清空也不许空态覆盖真实名单（被拦可本机手动删除补回，被覆盖不可恢复）。账户级加密同步尚无真实站点验证（OB-SYNC-001 三项验收为空），该取舍当前无线上影响。
- 门禁变化（AGENTS.md:97-99 要求，该文件仅余 312 字节按冲突记此）：`docs-check.cjs` 删恒假"工作区干净"检查，新增 README 公开版本不得超前于 `@version`、PLAN 活动区不得残留 `status: verified` 两条（README 声明找不到时报错而非静默跳过，防措辞漂移使检查失效）；`run.cjs` 退出码由"只看断言"改为"断言+pageErrors+console.error"，FAILED 打印 FAIL CATEGORY。
