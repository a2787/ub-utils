# OmniBlock 历史维护索引

历史维护事实已从根目录长台账中分离。AI 默认只读取 [当前状态](CURRENT.md)；只有需要追溯某次根因、验证纠正、
版本决策或发布边界时，才按本索引读取历史。

## 归档

| 文件 | 范围 | 读取规则 |
|---|---|---|
| [plans/2026-08-30-v0.46.0.md](plans/2026-08-30-v0.46.0.md) | 0.46.0 已关闭的治理、桥接、生命周期与数据边界计划 | 只在追溯计划验收与证据时读取；未关闭项仍以 PLAN 为准 |
| [plans/2026-09-07-ob-ai-003.md](plans/2026-09-07-ob-ai-003.md) | AI 分析 watchdog、抖音探针注入清理与开发扩展 loopback service worker | 只在追溯本轮卡死修复与证据时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ai-004.md](plans/2026-09-07-ob-ai-004.md) | AI 当前已观察内容全量分批分析与抖音评论/弹幕控件后缀清洗 | 只在追溯本轮分批与正文清洗证据时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ai-005.md](plans/2026-09-07-ob-ai-005.md) | loopback AI 请求超时根因、持久化开发扩展桥接快速失败与错误文案区分 | 只在追溯本轮桥接降级修复证据时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ai-006.md](plans/2026-09-07-ob-ai-006.md) | 抖音真实评论复合控件尾缀清洗与 265 条四批 AI 验收 | 只在追溯本轮正文清洗修复与真实页面证据时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ai-007.md](plans/2026-09-07-ob-ai-007.md) | AI 网关重试超时预算与持久化开发扩展 service worker 桥接修复 | 只在追溯本轮超时根因与 245 条四批真实页面验收时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ai-008.md](plans/2026-09-07-ob-ai-008.md) | 抖音一键加载评论/弹幕并直接进入 AI 分析与人工审核 | 只在追溯一键编排、播放器状态竞态修复与 376 条真实页面验收时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-ui-002.md](plans/2026-09-07-ob-ui-002.md) | B站/抖音统一内容屏蔽标签弹窗与 AI 设置迁移 | 只在追溯三标签宿主、入口合并和本轮真实/阻断证据时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-07-ob-bili-001.md](plans/2026-09-07-ob-bili-001.md) | B站入口右下统一、正文清理与弹幕 hash→UID 按需关联 | 只在追溯 v0.50.0 B站修复、持久化真实 smoke 和 UID 安全边界时读取；当前限制仍以 CURRENT 为准 |
| [plans/2026-09-10-ob-ai-014.md](plans/2026-09-10-ob-ai-014.md) | v0.55.0/v0.56.0 作品语境 AI 屏蔽、紧凑上下文协议与远期边界收口 | 只在追溯作品语境契约、真实输入预算、v2 线协议和字幕/音频/画面预留决策时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-09-11-plan-closure.md](plans/2026-09-11-plan-closure.md) | 2026-09-11 收尾轮关闭的 11 个计划项终态、证据与恢复动作 | 只在追溯已关闭项的交付范围与残留去向时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-09-12-tablet-track-sealed.md](plans/2026-09-12-tablet-track-sealed.md) | 2026-09-12 平板线封存记录：已发布状态、重启待办与恢复动作 | 只在重启平板线（OB-TM-001/OB-SYNC-001）时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-09-13-current-dated-archive.md](plans/2026-09-13-current-dated-archive.md) | 为守住 CURRENT 的 24 KiB 预算移出的日期条目原文：OB-AI-001/002/003、OB-AI-003~007、OB-BILI-001、OB-RULE-002（2026-09-13）、OB-CTX-001 v0.57.4 日期条目（2026-10-27 追加）与 OB-AI-014/OB-TM-001/OB-SYNC-001/OB-RULE-001 2026-09-10~09-12 日期条目（2026-10-28 追加） | 只在追溯对应日期的范围、证据、限制与当时发布状态时读取；不追加当前状态 |
| [plans/2026-10-27-plan-closure.md](plans/2026-10-27-plan-closure.md) | 2026-10-27 移出活动计划的 4 个已 verified 项（OB-RULE-001、OB-REL-001、OB-CTX-001、OB-MAINT-002）终态原文 | 只在追溯各项验收证据与残留边界时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-10-30-plan-closure.md](plans/2026-10-30-plan-closure.md) | 2026-10-30 移出活动计划的 3 个已 verified 项（OB-RULE-004、OB-UI-003、OB-MAINT-004）终态原文（2026-10-30 回写轮补登记） | 只在追溯各项验收证据与残留边界时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-11-18-plan-closure.md](plans/2026-11-18-plan-closure.md) | 2026-11-18 移出活动计划的 3 个已 verified 项（OB-BRIDGE-001、OB-STORE-001、OB-MAINT-003）终态原文 | 只在追溯各项验收证据与残留边界时读取；当前事实仍以 CURRENT 为准 |
| [plans/2026-11-18-current-history-archive.md](plans/2026-11-18-current-history-archive.md) | 为守住 CURRENT 的 24 KiB 预算移出的 2026-09-06~2026-10-29 早期日期条目原文（含 2026-09-13 仓库事故、2026-10-28 ×2、2026-10-27、2026-09-13/11、已发布历史路由） | 只在追溯对应日期的范围、证据、限制与当时状态时读取；措辞逐字保留，不追加当前状态 |
| [plans/2026-10-30-current-dated-archive.md](plans/2026-10-30-current-dated-archive.md) | 2026-10-30 为守住 CURRENT 预算移出的 2026-10-27 日期条目原文（OB-MAINT-003、OB-UI-003、OB-RULE-004、v0.60.0/v0.61.0 事实路由、OB-RULE-003、OB-AI-015、接手调查） | 只在追溯对应日期的范围、证据与当时状态时读取；不追加当前状态 |
| [plans/2026-11-23-plan-closure.md](plans/2026-11-23-plan-closure.md) | v0.64.0 一键操作与维护工具的已关闭计划 OB-UI-004、OB-MAINT-005 | 原验收范围与限制 |
| [plans/2026-12-25-current-history-archive.md](plans/2026-12-25-current-history-archive.md) | 2026-10-30 的存储恢复、只读降级、桥接修复与 v0.63.2 发布记录 | 保留原文和证据，仅修正链接 |
| [plans/2026-12-26-plan-closure.md](plans/2026-12-26-plan-closure.md) | v0.64.1 本地候选的名单、撤销、AI、维护及发布工具五项 | 离线验收和后续限制，公开交付见 CURRENT |
| [plans/2026-12-26-v0641-validation.md](plans/2026-12-26-v0641-validation.md) | v0.64.1 交付前的三节验证记录 | 升级、扫描和修复依据，交付后状态见 CURRENT |
| [plans/2026-12-26-context-closure.md](plans/2026-12-26-context-closure.md) | OB-AI-018 至 026 的原范围、验收及离线结论 | 追溯实验和未达标路线，真实站点及真人证据仍待补 |
| [plans/2026-12-26-reading-closure.md](plans/2026-12-26-reading-closure.md) | OB-AI-029 至 031 合成弹幕与个人阅读工具 | 追溯定位、换序、试写、纠偏、验收及未达标路线 |
| [plans/2026-12-26-reading-validation.md](plans/2026-12-26-reading-validation.md) | 027 至 031 的三节验收记录 | 弹幕、定位、试写、排序和本地复核 |
| [plans/2026-12-26-first-reviews.md](plans/2026-12-26-first-reviews.md) | 0.65.0 与 0.65.1 桌面交付和验收原文 | 追溯人工复核、临时反馈、首轮升级和撤销 |
| [plans/2026-12-26-tone-closure.md](plans/2026-12-26-tone-closure.md) | OB-AI-032 与 039 的合成反话与复读 | 同人换事及保留异议的验收和失败条件 |
| [plans/2026-12-26-timeline-closure.md](plans/2026-12-26-timeline-closure.md) | OB-AI-036 至 038 的时间线与试写 | 复查错选、缺段与三次换序 |
| [plans/2026-12-26-kit-closure.md](plans/2026-12-26-kit-closure.md) | OB-AI-033 与 OB-REL-005 | 0.65.2 和独立离线包 |
| [plans/2026-12-26-event-validation.md](plans/2026-12-26-event-validation.md) | 032、036 至 039 的验证 | 反话、时间线、复读与异议 |
| [plans/2026-12-26-november-validation.md](plans/2026-12-26-november-validation.md) | 2026-11-18 至 11-23 三节桌面记录 | 追溯 0.63.3、0.63.4、0.64.0 的存储限制、初次提示、旧页面与安装观察 |
| [plans/2026-12-26-pair-closure.md](plans/2026-12-26-pair-closure.md) | OB-AI-040、043 | 两位弹幕作者与分句归属 |
| [plans/2026-12-27-context-delivery.md](plans/2026-12-27-context-delivery.md) | 0.65.2、0.65.3 交付及 OB-AI-041 旧计划 | 复核引文、弹幕归属、离线实验室与独立评测前的验收条件 |
| [LEGACY-HISTORY.md](LEGACY-HISTORY.md) | 文档重组前的完整维护与交接记录，保持原顺序和原文字 | 只读历史；不追加当前状态，不作为当前规则来源 |

本次重组没有删除历史内容，只把它移出每轮必读路径。归档文件约 229 KB，故明确标为不可编辑历史资产，
不计入活动文档预算；以后若需要修订某条历史，新增小型更正条目并在本索引登记，不回写归档。

## 当前事实与历史的判定

- 版本、分支、证据、限制和下一步：以 `docs/maintenance/CURRENT.md` 为准。
- 流程、安全红线和文档大小：以 `AGENTS.md`、`docs/KNOWLEDGE_TREE.md`、`docs/MAINTENANCE_WORKFLOW.md` 为准。
- 旧条目中的“候选”“未发布”“下一步”只代表当时状态，不得覆盖当前状态。
