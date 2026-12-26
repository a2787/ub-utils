# 0.65.2、0.65.3 交付与事件对照计划原文

维护者于 2026-12-27 从 [CURRENT](../CURRENT.md) 移入九节原始记录，并从 [PLAN](../PLAN.md) 移入评测完成前的 041 计划。只修复相对路径。只读归档，不再追加，不计活动预算。当时提到的候选和待办均保留原意。[独立结果](../../../scripts/context-lab/EVENTS.md)另存。

## 2026-12-26 v0.65.3 交付

- `structure regression`　`node scripts/context-lab/check.cjs` 226 项通过。发布预检与 37 组发布回归通过。GitHub master、附注标签、Release 目标在交付时均为 `783fb5d`。Release 正文核对一致。tag 与 master 两条 raw 首次通过，独立再取均 HTTP 200，1248207 字节，版本、构建和 LF 全文相符。[脚本 CI](https://github.com/a2787/ub-utils/actions/runs/51962723480) 及[事件题封存 CI](https://github.com/a2787/ub-utils/actions/runs/51957506029) 均通过。后续交接不改标签。
- `blocked`　未核实日常浏览器是否收到更新，真实页面验证仍按要求暂缓。

## 2026-12-26 逐人核对与完整分句

- `structure regression`　OB-AI-040、043。按[两人对照](../../../scripts/context-lab/CONTRACT.md)锁定 16 对人工合成弹幕和旧、新脚本请求后，本机完成 64 次录制。`node scripts/context-lab/product_fresh.cjs replay` 核对四份完整答复与全部回放。两款模型的后一句找回数各从 0/6 提到 5/6。前一句从 0/4 到 2/4、4/4。错送均 0。要求不确定的后句仅明确答对 1/4、0/4。两者都漏了连续两个刷屏号召的后一句。
- `structure regression`　逐项复读 7、9 条实际建议，原文归属与理由方向满足预设。4B 第 4 对将刷屏归成围攻，5、10、15 可能把行为或骂人的词直接当成对象。Instruct 第 2、10 对的另一种解释引入了没有充分依据的背景。按预设限人工复核，不提高权限。首版草稿中无声明、否认独立、改引标题也进入建议，修正后拒绝三项。`node test/ai-discussion.cjs` 47 组通过，脚本 23498/23500 行。
- `structure regression`　`node test/userscript-assembly.cjs --isolated` LF 源码相符。`node test/userscript-upgrade.cjs` 逐版保留 5 个 GM 值。`node test/tampermonkey-offline.cjs` 首装和 0.65.2、0.65.1、0.65.0、0.64.1、0.64.0 五路升级均通过，隔离 Tampermonkey 5.5.1，最旧版自身初次启动仍有一次已知异常。另测 `node test/degraded-storage.cjs` 15 项通过、页面错误 0。`node test/maintenance-check.cjs --local-only` 55 步通过，含已封存的两模型实际候选请求与回放。详见[计划归档](2026-12-26-pair-closure.md)。
- `blocked`　Mimosa scan-2026-12-26T14-07-40.314Z-498789733f1b，三份文件与封存 `8f9241492d62d8024f5f51f6ae8649294bcfe5635384a19aef65461b58f2e760` 核对相符。选中 34 个文件，读取和解析失败 0。15 高、28 中、1 低，44 个发现编号与上一轮相同。仍有覆盖缺口，结论 `inconclusive`。
- `blocked`　没有真人标注和生产站观察。脚本使用读者所选模型，不携带本机权重，不能外推上述样本的表现。

## 2026-12-26 分开核算两位弹幕作者

- `structure regression`　[eca8270](https://github.com/a2787/ub-utils/commit/eca8270f14b2b2b929b4e0d96c56fbff1eecdd5c) 的 `node scripts/context-lab/check.cjs` 215 项和 `node test/ai-context.cjs` 通过，独立 16 对按既定方法核读，先固定 [输入摘要](../../../scripts/context-lab/product_seal.cjs)，尚未对新题运行推理。

- `structure regression`　OB-AI-043。两套 4B、五种问法、每种八个双人请求，共 80 次本机生成。同样的 user 消息、不同 system，逐人核对省略、主动暂缓、拦回、送审、超时与证据归属。单改格式虽消除虚构直接回复，两款仍未找回后一句。加入归属对照示例后分别找回 3/4、2/4，未多送任何人。第一条无需声明独立的校验漏洞先复现，三处反例已在隔离候选修正。同一组录制前后结果一致。核对 6000 与 6001 毫秒、改变顺序与修订。七组统计和封存反例通过。[预设和回放](../../../scripts/context-lab/CONTRACT.md)
- `blocked`　尚未在新材料上检验，模型仍会解释与结论相反。未更改安装脚本。逐站、真人与自选服务的效果未核。
- `structure regression`　实验包文档与入口 `047071f` [CI](https://github.com/a2787/ub-utils/actions/runs/51949525699) 已通过。

## 2026-12-26 离线语境实验室交付

- `structure regression`　OB-AI-033、OB-REL-005。工具源码 [eb9da47](https://github.com/a2787/ub-utils/commit/eb9da476efe3ad9b0dbca8fad545419ff6d15719) 的 [CI](https://github.com/a2787/ub-utils/actions/runs/51946193775) 通过。两种换行的独立检出重建一致，`node test/context-kit.cjs` 验首页及八页通过。首次将 [ZIP](https://github.com/a2787/ub-utils/releases/download/v0.65.2/OmniBlock-Lab-v0.65.2.zip) 随 v0.65.2 提供，未变更脚本、标签或发布说明。经 GitHub 下载回本机，1336281 字节，11 文件及 10 个内部摘要逐一相符。Node 和 Python 复核通过。[精确来源与 SHA-256](../../../scripts/context-lab/KIT.md)
- `blocked`　合成材料与离线录制，尚无独立读者证据、实际页面或真实评论误伤率。

## 2026-12-26 弹幕被当作直接回复的复现

- `structure regression`　OB-AI-040/043。按合成时间先后排列八对弹幕，断言请求里没有直接回复。Qwen3.5-4B 在 v0.65.2 同一版八个双消息问答中，七次把依据写成直接回复，一次空返回。整体改写候选八次均写成直接回复，后一句均无建议。用旧版纯评论请求回放两套模型，保留原提示、只校验完整分句的候选分别仍为 3/4 找回、1/4 误送和 1/4 找回、0/4 误送。
- `blocked`　这些是开发用例。是否受示例影响还需独立对照，不能等同真实提供商表现。

## 2026-12-26 交付前离线验收

- `structure regression`　OB-AI-033/036/038。固定回放首版通过，带本机模型的页在首条试句失败。定位到切换录制的下拉框与嵌入权重同名。新增冲突断言先失败，改名后 `context-timeline --local` 核验 192 个输入、336 个视图、1008 个分数。13 个与独立计算相差 0.00001，双阈值选择全部相同。自拟页含本机权重，不公开。
- `structure regression`　`node scripts/context-lab/check.cjs` 208 项通过。`node test/ai-context.cjs` 已核固定页 48 组 1008 排列、2016 次模型对照及两种首页各 15 种宽度。`verify_kit_test.py` 13 项、维护与发布模拟、代码健康和两种换行文档检查通过。公开 ZIP 单独构建核对。
- `structure regression`　OB-AI-040。第一版改写整段提示的隔离候选在原 8 条合成评论上，4B 找回仍 3/4，误送从 1/4 增至 3/4，Instruct 找回从 1/4 至 2/4，误送从 0/4 至 1/4。含模型结论与理由自相矛盾。暂不采用这个提示。后续须将分句校验与问法变化分开测。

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

## 评测前的计划

### OB-AI-041 — 先找这句在说哪件事，再读态度

- status: in_progress
- priority: P1
- scope: 032 换事题两模型均无一组全对。将它作为排错材料。尝试以低成本中文相关性模型为每条发言寻找能解释它的事件，分别量出选段、读反话、材料缺失和选错时的影响。和现成的单字、BGE、直接读上下文比较。只读已公开或新编的离线合成材料。回退至 032。
- non-goals: 不采集视频、评论、私人试句或用户历史，不改线上模型、运行权限、已有封存和名单，不把看过的成绩重新称为独立验证。
- dependencies: none
- acceptance: required
  - [ ] 先用旧题验证可行性，另行固定方法、拒选和关键信息缺失的对照。为新题保留预设与独立审核。比较同一人的不同事件，单独说明选准和理解准确之间的差距。
  - [ ] 复算整组、漏掉取笑、错送批评、错配、无依据硬选和计时。可逐条重现失败。即使有收益也不自动隐藏。
- evidence: `structure regression`　[032](../../../scripts/context-lab/PRAGMATICS.md) 换事 4B 正常读法命中 36/72，放错场景仍为 35/72。
- next: [事件对照](../../../scripts/context-lab/EVENTS.md)已将定位、理解与证据不足分别设限。开发录制复算一致。新题与去重清单已封存，按层独立核对，不按分数删题或改阈值。
- updated: 2026-12-26
- supersedes: none
