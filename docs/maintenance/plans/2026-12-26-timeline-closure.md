# 时间线与本机试写的验收

2026-12-26 归档，只读追溯。验收指完成合成对照和离线工具。模型是否有足够依据另按预设判断。没有把弹幕发给在线服务，也未接入名单。当前状态见[维护记录](../CURRENT.md)，新计划见[活动项](../PLAN.md)。

### OB-AI-036 — 迟到的弹幕与缺失的背景

- status: verified
- priority: P1
- scope: 只用自编场景说明，比较按出现时间、用字重合和语义找回弹幕指向。保持句子不变，换掉能解释它的那一段，检查方法会不会把另一段硬凑成依据。独立回放可供核对。本机可另写短例。回退点为 8e0445f 的独立工具。
- non-goals: 不访问视频、字幕、浏览记录或站点，不把相邻弹幕当成事实或直接回复，不判断违规、不改变安装版与名单。
- dependencies: none
- acceptance: required
  - [x] 先用 029 的旧题约定拒答条件和验收，封存后另写新题。
  - [x] 无对应、缺段、能定位分开计数，核准替换前后都对的比例和失误。
  - [x] 固定回放不含权重。自拟输入仅本机计算。核对换序、隐藏、恢复、改写和取消，无外连、无持久记录。
- evidence: `structure regression` 029 中独立题有 3 条没有唯一目标，三种相似度仍都给了一个位置。
- next: 固定版可回放 48 组。自拟版已测本机计算与取消，未打包权重。见[时间线](../../../scripts/context-lab/TIMELINE.md)。
- updated: 2026-12-26
- supersedes: none

### OB-AI-037 — 本机试写反话

- status: verified
- priority: P1
- scope: 在 032 的固定回放之外，给一条自己编的表面称赞和两段事实，比较只看原句与分开读两种场景。能查看四种读法、顺序偏差与证据不够。使用 030 的隔离窗口及进程管理。关闭窗口即退回固定回放。
- non-goals: 本人主动填写的文字仅在本机即时使用。不接名单、不保存、不上传、不启动常驻服务，不修改 032 模型或问法。
- dependencies: none
- acceptance: required
  - [x] 只读用户本次输入。核对固定提示和校准、失败不出结果、改写与取消、清空、键盘和窄屏。
  - [x] 两款本机模型用合成材料核对真实计算、关闭窗口、在途取消和进程回收。
- evidence: `structure regression` 自拟输入的公共隔离机制见[试验台](../../../scripts/context-lab/STUDIO.md)。
- next: 单机模型的启动、退出、取消与回放见[反话试写](../../../scripts/context-lab/PRAGMATICS.md)。
- updated: 2026-12-26
- supersedes: none

### OB-AI-038 — 先判断有没有足够的画面依据

- status: verified
- priority: P1
- scope: 036 语义定位只找对 8/72。复用 029 已冻结的语言模型定位问题，在 036 的同文与缺段反例上逐题换序，再用独立新题检查一次。仅做离线定位。回退独立页至 036 即可。
- non-goals: 不推断作者违规，不运行真实画面识别、抓取或服务，不改变用户脚本、线上模型或名单。
- dependencies: OB-AI-036
- acceptance: required
  - [x] 锁定旧定位问法、缺段对照和否决项。保留上轮成绩可见的限制，再封存新题，锁定后方可录制。
  - [x] 核对两款本机模型、每个候选位置、换序不一和延迟，回放可复查命中、硬选与拒选。
- evidence: `structure regression` 036 已知结果与例子见[时间线](../../../scripts/context-lab/TIMELINE.md)。
- next: 新旧结果单列。两款模型与每段换序复算见[时间线](../../../scripts/context-lab/TIMELINE.md)。独立读者和真实画面仍无数据。
- updated: 2026-12-26
- supersedes: none
