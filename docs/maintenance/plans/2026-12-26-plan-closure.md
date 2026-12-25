# 2026-12-26 桌面维护计划收尾

本页归档 2026-12-25 至 26 日的五项本地修复及原验收条件。后续维护不在本页追加状态。
本轮只验证本地候选 v0.64.1（`0.64.1-storage-undo`）。所有 `verified` 仅对应下方限定的
`structure regression`。真实安装、页面及公开交付仍为 `blocked`，原因和恢复入口见
[CURRENT](../CURRENT.md) 和 [PLAN](../PLAN.md)。公开版本仍为 v0.64.0，无个人数据迁移或平台写入。

## 复核入口

- `node test/maintenance-check.cjs --local-only` 运行主矩阵。另跑 `node test/userscript-upgrade.cjs` 与隔离副本内的 `node test/degraded-storage.cjs`。
- 细查 `node test/recent-actions.cjs`、`node test/ui-settings.cjs --undo-only`、`node test/userscript-product.cjs`、`node test/ai-lifecycle.cjs`。
- 发布和维护分支仅用封闭模拟进程测试。见 [维护流程 §5](../../MAINTENANCE_WORKFLOW.md#5-验证矩阵) 和 [版本说明](../../changelog/v0.64.1.md)。

## 已完成的本地计划

### OB-STORE-002 — 主名单异常读取、跨标签冲突和备份兼容

- status: verified
- priority: P0
- scope: 继承 OB-STORE-001 的只读降级和 v0.63.3 空态保护，覆盖 GM 读取、变更通知、待写冲突、同值重试、备份版本。
- non-goals: 不迁移数据，不碰真实名单，不用空态或无条件合并覆盖用户删除，不改变同步协议。
- dependencies: none
- acceptance: required
  - [x] 启动及外部通知读取异常或内容损坏时，原主键和备份字节不变，状态可诊断。首次明确缺键、正常读取和显式恢复有对照。
  - [x] A 写失败后 B 新增身份，A 同值重试不会误报已保存，后续操作不能覆盖 B。恢复路径保留双方已确认的数据。
  - [x] 外层、记录和混合未知版本备份均不自动覆盖。合法旧格式、空环和正常轮换仍可用。
  - [x] 主键丢失而非空快照或同步基线仍在时，禁止当成新安装。显式确认可恢复可信非空数据，确认期间他页更新则中止。
  - [x] 提示词、反馈、同步基线读取失败或变更时，禁止用默认值覆盖，阻止旧请求继续同步。
- evidence: `structure regression` 旧版在读取抛错后改设置使 1 条变 0 条，跨页冲突使 2 条变 1 条，未知版本记录被替换。状态测试 58 项、产品测试 10 项、升级五键回放与扩展桥降级 15 项通过。
- next: 用隔离的脚本管理器和合成数据确认真实 GM 通知及配额行为。
- updated: 2026-12-26
- supersedes: none

### OB-UI-005 — 浮条、菜单、最近操作共用撤销

- status: verified
- priority: P1
- scope: 延续 OB-UI-004，撤销只处理本次实际新增且仍归本次操作的身份，三入口共用操作记录。
- non-goals: 不改平台入口、隐藏适配、默认直提和批量确认，不将临时 AI 作用域扩大到永久名单。
- dependencies: none
- acceptance: required
  - [x] A、B 连续屏蔽，浮条撤销 B 后菜单一次恢复 A。正常倒序撤销和空记录提示保持可用。
  - [x] 批量撤销后重新加入 A，旧批量记录、旧浮条及重载后都不能移除新 A。已存在身份不产生虚假撤销。
  - [x] 两种跨页通知顺序、坏历史和旧版无归属记录均不误删。AI 后台补充与原操作一并撤回。
  - [x] 三入口撤销最后一人写失败时都提示未保存。只有原操作内容一致且无冲突时能重试写空。
- evidence: `structure regression` v0.64.0 先撤销 B 后仍有两条历史，旧批量记录重载后能误删新 A。撤销存储 15 项、三入口及写失败专项 17 项、快捷屏蔽 44 项通过，包含跨页、撤销后重加、关联备注和末项重试。
- next: 在真实脚本管理器中确认不同标签页的更新顺序，逐站验收按 OB-VERIFY-001。
- updated: 2026-12-26
- supersedes: none

### OB-AI-017 — 审核依据、请求生命周期与自动分析上限

- status: verified
- priority: P1
- scope: 在 OB-AI-015/016 的手动默认、持久缓存和自动分析上限上，修正待审准入、旧响应失效和同页增量累计。
- non-goals: 不接公网检索，不调用真实模型，不自动写名单，不改变手动分析完整性。
- dependencies: none
- acceptance: required
  - [x] 未核查事实不因未命中或否定规则进入待审。正面矛盾依据与独立非事实规则保留正向对照，确认前零写入。
  - [x] 改规则、提示词、路由或停用后，强制回调不产生旧候选或污染新缓存。新配置可重分析。
  - [x] 同页 260 条再增 1 条，自动请求仍为 80+80+80，剩余 21 条可手动处理，换页恢复预算。
- evidence: `structure regression` v0.64.0 额外未命中规则改变待审判定，旧响应在路由切换后恢复候选，同页发出第 4 批 21 条。客户端生命周期 10 组、自动开关 11 项、AI 审核 28 项通过。含跨页提示词通知、路由取消、同页预算及人工确认后的后台撤销。
- next: 保留人工审核和默认手动。模型效果需另用获授权的评测样本确认。
- updated: 2026-12-26
- supersedes: none

### OB-MAINT-006 — 跨平台源码核对与纯本地回归

- status: verified
- priority: P1
- scope: 延续 OB-MAINT-005，统一本地与 CI 候选 SHA-256 口径，提供不访问真站的本地验证入口，核对必跑清单。
- non-goals: 不改 CI/CD 配置、安装依赖或放宽门禁，不替代实际页面和安装态验收。
- dependencies: none
- acceptance: required
  - [x] LF、CRLF 同内容通过，真实字符、尾行变化及错误祖先仍被拒绝。文档在两种行尾下均不超预算。
  - [x] 本地模式覆盖现有 34 组与探针分类自检，必跑缺失非零退出，不发现目标、同步扩展或连接专用浏览器。
- evidence: `structure regression` 旧校验仅换行为 LF 就失败。远端连续四轮卡在同一检查，默认总检含真站且漏 12 组本地项。两种行尾文档门禁均通过，破坏源码内容和祖先关系的负例均被拦截。纯本地 55 步包含 34 组共享基线和 3 组补充测试。
- next: 授权交付后按 OB-REL-003 核对远端 CI 的实际分步结果。
- updated: 2026-12-26
- supersedes: none

### OB-REL-002 — 发布后重试和实际更新地址

- status: verified
- priority: P1
- scope: 修复通用发布工具首次未命中后无法重试的问题，分别核对 tag 和实际 master 更新出口，缺失必跑脚本须提前停止。
- non-goals: 不执行真实发布、不改远端、分支、更新 URL、历史版本或凭据。
- dependencies: none
- acceptance: required
  - [x] 模拟第一次未命中、第二次命中和持续失败。区分已发布、版本路径已核对、更新路径待核对，重试不重做发布。
  - [x] 缺脚本在远端写入前报错。离线测试不得发出真实写入。
  - [x] 演练和发布标志冲突、空值和重复参数均在运行外部命令前退出。
- evidence: `structure regression` 旧版模拟首次返回空响应，重试前抛出未定义的 promisify。v0.64.0 历史首次命中未触发该分支。模拟重试、超时、重定向、内容差异、缺少必跑脚本和冲突模式断言通过。
- next: OB-REL-003 跟踪真实交付状态，不使用发布动作试错。
- updated: 2026-12-26
- supersedes: none
