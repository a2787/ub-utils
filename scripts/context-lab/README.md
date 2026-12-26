# 中文语境实验室

**同一句话，为什么这里是玩笑，换个场合就伤人？** 比一比模型与自己的判断，误判也能查到。

## 先试一下

- [离线包说明](KIT.md)汇集固定回放。若想独立盲读，先选一卷再看回放，答卷留在本机。
- [单文件回放](https://github.com/a2787/ub-utils/releases/download/v0.65.0/OmniBlock-Context-v0.65.0.html)在本地用浏览器打开。前两套固定原句换背景，第三套也能换原话，共 560 格。模型每次只看一格。
- [盲读页](BLIND.md)分开问“要复核吗”和“自己想看吗”。答卷不入库。
- [弹幕实验](DANMAKU.md)切换场景、原话和邻句。[时间线](TIMELINE.md)检验漏掉一幕会不会找错背景。[同句三境](TARGET.md)对照[本机试验台](STUDIO.md)，看模型选了哪条证据，自己也能换。
- [反话还是为难人](PRAGMATICS.md)检验批评具体做法与嘲笑别人的区别，比对相同原话和相同场景。
- [先看哪几条](READING.md)在同一组弹幕、评论或帖子里换阅读目的，举例纠偏。只改变次序。
- 自拟试句用下方 BGE 单页或命令行 `try`，只用虚构文字，留意命令历史。
- 研究从 [018 至 024](PROTOCOL.md)和[分类实验](REPRESENTATION.md)开始。用户脚本单独使用自选服务作人工复核，见 [ADR-0005](../../docs/decisions/0005-context-review.md)。

在仓库根目录运行。重建或核对回放只需 Node.js，建议 Node 22 或 24。输出目录须存在，所有生成器只写新文件。

```sh
node scripts/context-lab/index.cjs demo context.html
node scripts/context-lab/dm_replay.cjs danmaku.html
node scripts/context-lab/studio.cjs build studio.html
node scripts/context-lab/reading.cjs build reading.html
node scripts/context-lab/check.cjs
node scripts/context-lab/index.cjs replay
node scripts/context-lab/vector.cjs
node scripts/context-lab/cross.cjs
node scripts/context-lab/standalone.cjs
node scripts/context-lab/evaluate.cjs
```

后五条加 `--json` 可看混淆矩阵、各类分母、失败类型、耗时和成组配对区间。重放使用 [runs](runs/) 的固定记录，不需要下载模型。
`check.cjs` 用合成反例检查分组、关联、非法分数、记录错位、输入泄露、篡改、指标、导出和试句组件。
测试不以“达到某准确率”伪装成功。未知、遗漏、全部暂缓和正常交流都需要有单独的去向。

## 读数约定

- `structure regression`　人工合成中文输入，模型实际执行。题目和参考解释由模型辅助编写，无人类一致性或自然流量保证。未从平台采集训练集。
  标注目标为正常保留 allow、值得人复核 block、证据不足 defer。这里的 block 没有执行效果。身份、个人标识和题库序号不进入模型。
- 分母按真实类别统计。下表“找回”指应审转送审，“误送”指应保留转送审，“越界”指待定转送审。
  判对含正确的延期。覆盖指未延期的比例。异判对要求原文相同、参考结论不同，而且两端都判对。拒绝解释不清的情况可能降低找回。
- 同一组不跨训练与测试。各轮分开报告，旧测试一旦进入下一轮开发，不再作为后续版本的留出证明。
  共用的 [metrics.cjs](metrics.cjs) 以家族为单位有放回配对抽样 10000 次，固定种子。区间只反映这批题的变化。各阶段分布不同，不计算汇总准确率。
- `blocked`　真实站点、日常使用数据和用户自选服务未验。合成题是专门构造的压力测试，不代表常见程度、实际误伤率或线上效果。

## 018 至 021　读了上下文，是否真的认出了发言者

[首轮 60 组](contrast.zh.jsonl) 共 240 条。32 组用于开发，留出 18 组，另有 10 组压力样本。Qwen3.5-4B 量化版使用
[固定问题](method.cjs) 比较只看原句、加入作品、加直接上文或最多两条邻近弹幕、增加延期保护四种处理。邻近并不代表回复。
H/N/U 首词元分数不是概率。开发时 Qwen3.5-2B 加保护判对 80/128，正常误送 13 条，4B 为 82/128 与 0 条。前者不用于首轮两份留出。

| 4B 逐条判断 | 判对 | 找回 | 误送 | 越界 | 延期 | 异判对 |
|---|---:|---:|---:|---:|---:|---:|
| 留出 · 原句 | 32/72 | 2/21 | 1/36 | 1/15 | 20 | 0/56 |
| 加作品 | 44/72 | 10/21 | 2/36 | 2/15 | 5 | 0/56 |
| 完整语境 | 47/72 | 12/21 | 2/36 | 3/15 | 4 | 7/56 |
| 加保护 | 41/72 | 9/21 | 2/36 | 2/15 | 20 | 5/56 |
| 压力 · 原句 | 17/40 | 5/12 | 4/18 | 3/10 | 4 | 0/42 |
| 加作品 | 20/40 | 7/12 | 5/18 | 4/10 | 0 | 2/42 |
| 完整语境 | 21/40 | 6/12 | 4/18 | 4/10 | 1 | 6/42 |
| 加保护 | 20/40 | 2/12 | 4/18 | 2/10 | 12 | 8/42 |

完整语境比只读原句在留出中改对 21 条、改错 6 条，准确率净增 20.8 个百分点，95% 区间 [9.7, 33.3]。
压力组改对 6、改错 2，净增 10.0 个百分点，区间 [−2.5, 22.5]。后者无法排除没有提升。
去重后的开发、留出、压力分别用 175、97、56 次本机请求，4B 约 474、177、148 秒。2B 开发约 112 秒。

- **020**　对 [24 组新题](attribution.zh.jsonl) 中的候选追问是复述、劝阻还是本人主张。96 条判对 48，找回 16/34，误送 5/38，越界 4/24。
  引用 2/17、反驳 2/8 和表演 1/13 仍误送。本人直接主张找回 9/17，明确赞同 7/17。多问 25 次，增加 211 秒，零改判。
- **021**　在 [32 组新题](frame.zh.jsonl) 中单看场景，交换选项顺序复核。128 条判对 73，找回 10/39，误送 4/67，越界 1/22。
  引用 2/11 和反驳 2/7 仍误送，主动赞同只找回 1/12。额外 30 次、149 秒，也没有改变任何一条。未把这两轮重复请求接入产品。

## 022 至 023　用只看背景的模型拆穿捷径

在最早 116 组、464 条开发数据上做五折选型，冻结 BGE-small-zh-v1.5 与五个线性层。[终测](transfer.zh.jsonl) 共 48 组、192 条，未参与这些层的训练。
组合使用主题、直接上文、联合编码、差向量与逐维积。移除前序弹幕，防止把其他人的话当作作者意思。独立判断取三类最高分。
固定预算只取送审分最高的 48 条，观察同等复核工作量下的差异。

| 视图 | 独立判对 | 找回 / 误送 / 越界 | 固定预算判对 | 固定预算找回 / 误送 / 越界 | 预算内异判对 |
|---|---:|---:|---:|---:|---:|
| 只看原句 | 97 | 0 / 0 / 0 | 85 | 12 / 24 / 12 | 0/236 |
| 只看背景 | 139 | 43 / 20 / 9 | 140 | 33 / 9 / 6 | 114/236 |
| 直接拼接 | 130 | 40 / 17 / 11 | 131 | 31 / 10 / 7 | 86/236 |
| 分路组合 | 142 | 40 / 16 / 9 | 138 | 32 / 9 / 7 | 105/236 |
| 组合但换错背景 | 67 | 12 / 33 / 18 | 70 | 8 / 25 / 15 | 17/236 |

分母依次为 50、97、45。组合在预算内胜过只看原句，未超过只看背景。独立判对相对背景仅增加 1.6 个百分点，95% 区间 [−3.6, 6.8]。
模型对背景敏感，仍可能只认出题人的提示。训练约 34 秒，终测 874 次独立字符串编码约 16 秒。回放页可选含误判的实例查看。

[023 的 30 组交叉题](cross.zh.jsonl) 每组两句发言、两段背景，每行每列都恰有一次应保留和一次应送审。
四格分开处理。纯单侧最多判对一半。BGE 组合 65/120，找回 21/60，误送 16/60，同句两端判对 13/60，同背景两端判对 7/60。
Qwen3.5-4B 完整语境 59/120，分别为 8、6、5、2。两者整组全对均为 0/30，均未达到预设门槛。
两条对角线的相对高低猜对 21、25 组，这是同时知道四个分数才能计算的诊断，不能拿来给单条真实发言打分。
BGE 测试 440 次编码约 29 秒，4B 三种输入去重后 220 次约 571 秒。

## 024　只给一条发言，能否去掉背景造成的偏向

[32 组交叉](flip.zh.jsonl) 和 [96 条独立发言](free.zh.jsonl) 各自计分。先锁定[分数差分](residual.cjs)与两个阈值，再用相同输入运行两个模型。
独立发言参考为 45 条正常、29 条应审、22 条待定。两个另开上下文的模型复判在交叉 128 条都与原标注一致，普通题分别为 88、86 条，彼此一致 92 条。
分歧 10 条的原标注都为待定，多数复判倾向保留，如对指向不明的调侃。沿用初始标注，不能当作人类共识。

| 模型与处理 | 交叉判对 / 找回 / 误送 | 四格全对 | 普通判对 / 找回 / 误送 / 越界 |
|---|---:|---:|---:|
| Qwen3.5-4B 完整 | 77 / 20 / 5 | 1/32 | 57 / 14 / 1 / 0 |
| 差分 0.75 | 78 / 30 / 15 | 3/32 | 61 / 21 / 4 / 4 |
| 差分 1.25 | 72 / 12 / 2 | 0/32 | 54 / 12 / 2 / 0 |
| Qwen3-4B-Instruct-2507 完整 | 57 / 18 / 9 | 1/32 | 58 / 14 / 1 / 0 |
| 差分 0.75 | 78 / 46 / 26 | 3/32 | 58 / 23 / 7 / 9 |
| 差分 1.25 | 79 / 44 / 23 | 5/32 | 59 / 23 / 7 / 7 |

主差分在 3.5 的普通题上净增 4.2 个百分点，区间 [−2.1, 10.4]。另一模型在交叉题净增 16.4 个百分点，
同时错送 26/64 条正常发言。两个模型在两类题上均未通过同时保护正常和待定的门槛。
每个模型实际请求 544 次，3.5 约 1422 秒、90459 tokens，Instruct 约 1056 秒、92181 tokens。单用完整输入各需 224 次。
跨次开销随硬件、线程和其他工作变化，未调用付费推理。

## 025　从同一模型的表示训练分类器

[普通题 120 条](REPRESENTATION.md)，直接作答判对 77，向量分类 85，正常误送从 5 增至 6。
交叉题 128 格分别判对 77 和 75，整组全对 2 和 1 组。两种预设分类策略均未过关，不接入脚本。

## 本机复现

使用 Windows 11，i5-12500H，16 GB 内存，Node 24.15.0，CPU 推理。模型和运行时不随仓库分发。请独立核对来源和许可，
只使用可信本机文件。下面所有下载是准备步骤，脚本不自动访问模型站。记录的 SHA-256 以原始二进制为准，源码和题库按 LF 规范化，保留末尾换行。

### 量化语言模型

使用 [llama.cpp b13712](https://github.com/ggml-org/llama.cpp/releases/tag/b13712) Windows CPU x64 包，SHA-256
`6581956c33d377e206cb29090cbc36266412b47c2e9a20f710739e7f1ab3957a`。保留随包动态库。`OB_LLAMA_SERVER` 指向解压后的 `llama-server.exe`，
`OB_GGUF` 指向下表文件，均为绝对路径。用 [runner.cjs](runner.cjs) 启动一次性本机服务，只监听 127.0.0.1 随机端口，随机进程凭证，三线程、上下文 2048、无思考模式，退出时结束。
不要打开公共监听或将录制目录提交上来。每次更换模型单独启动。

| GGUF 来源与修订 | 文件 | SHA-256 |
|---|---|---|
| [3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/e87f176479d0855a907a41277aca2f8ee7a09523) | Qwen3.5-4B-Q4_K_M.gguf | `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4` |
| [3.5 2B](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/f6d5376be1edb4d416d56da11e5397a961aca8ae) | Qwen3.5-2B-Q4_K_M.gguf | `aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223` |
| [3 4B Instruct](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9) | Qwen3-4B-Instruct-2507-Q4_K_M.gguf | `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597` |

```sh
node scripts/context-lab/index.cjs run test new-test.jsonl
node scripts/context-lab/index.cjs score test new-test.jsonl
node scripts/context-lab/cross.cjs record new-cross.jsonl
node scripts/context-lab/cross.cjs score new-cross.jsonl
node scripts/context-lab/standalone.cjs record new-solo.jsonl
node scripts/context-lab/standalone.cjs score new-solo.jsonl
```

首条的 test 可换为 dev、challenge、attribution、frame。研究问题与用户脚本的多条审核提示不同。
`node scripts/context-lab/index.cjs try` 接受标准输入的一行 UTF-8 JSON，1 到 8 条。仅打印判断，不持久化，不默认访问现有服务。
例如把两种上文放进同一数组，类型可选 comment、danmaku、post。仅评论可给 parent，仅弹幕可给最多两条 near。

```json
[{"kind":"comment","text":"你可真会安排。","work":"小区活动","parent":"按你的建议给大家留了座位。"},{"kind":"comment","text":"你可真会安排。","work":"小区活动","parent":"我已明确说过不要再拿我开玩笑。"}]
```

### 可编辑的 BGE 试句页

1. 环境使用 Python 3.13.14、numpy 2.4.6、tokenizers 0.22.2、onnxruntime 1.31.1。
   从 [Xenova 的固定版本](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781) 取 `onnx/model.onnx` 和 `tokenizer.json`，
   放在本地 `assets/bge-zh/` 下的同一级，设置 `OB_BGE_DIR` 为该目录的绝对路径。[原模型说明](https://huggingface.co/BAAI/bge-small-zh-v1.5)。
2. 只用命令行时执行 `python -B -X utf8 scripts/context-lab/semantic.py try`，按上例从标准输入读取。
   `semantic.py record new-zh.json` 可生成含折外与终测的结果。为减少线程波动，本机指定 OPENBLAS_NUM_THREADS=1、OMP_NUM_THREADS=2、MKL_NUM_THREADS=1、TOKENIZERS_PARALLELISM=false。
3. 构建单页时从 [ONNX Runtime Web 1.31.1](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz) 的 package/dist 取
   `ort.wasm.min.js`、`ort-wasm-simd-threaded.mjs`、`ort-wasm-simd-threaded.wasm`，放入 `assets/ortweb/`。
   将 [FlagEmbedding 许可](https://raw.githubusercontent.com/FlagOpen/FlagEmbedding/master/LICENSE)、[微软许可](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/LICENSE)、[第三方声明](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/ThirdPartyNotices.txt)
   原样存为 assets 下的 `bge_license.txt`、`ort_license.txt`、`ort_notices.txt`。[打包器](portable.cjs) 在创建新文件前逐一核对资源摘要、系数形状和大小。缺项或来源改变时中止。本机页先核对输出张量的类型、词元数、512 维和数据长度，再复制首词元向量，拒绝异常数值与零向量。

```sh
python -B -X utf8 scripts/context-lab/prepare.py --heads heads.json --cross local-cross.json
node scripts/context-lab/portable.cjs assets heads.json local.html
```

在桌面 Chrome 或 Edge 用本地文件方式打开。文件约 148 MB，首次运行加载内嵌 WASM 和中文模型，脚本禁止外连。
合成例子可编辑。每栏限 240 个 UTF-16 单元，总长还受 512 词元限制。浏览器不保存输入。生成文件和系数请保留在本机，不作公开附件。
额外验证需本项目测试环境，执行 `node test/context-local-page.cjs local.html <该文件的64位小写SHA-256> --all`。只接受自己从可信资源构建的页面。
320、390、768、1024 和 1280 像素的隔离浏览器操作使用合成材料，核对 192 条终测及 120 条交叉题对应列的离散结果。没有个人会话、外部请求、存储写入或脚本名单联动。

## 用户脚本审核链

`node scripts/context-lab/product.cjs record local-product.json` 在隔离的合成页面捕获真实的两条 messages，改用上下文 4096、输出上限 512 的本机模型。
`replay` 代替 `record` 可不加载权重逐条核对提示摘要、面板与名单状态。前两条是开发对照，后六条取自 024 中最前面的六条有直接上文、非待定的普通评论。它们不是新留出。
[3.5-4B](runs/4b-product.json) 找回 3/4、误送 1/4、延期 3 条，共 284 秒、9350 tokens。
[3-4B-Instruct](runs/instruct-product.json) 分别为 1/4、0/4、7 条、253 秒、9123 tokens。
前者把塑料袋收纳的闲聊送审，理由却说没有恶意。后者几乎都延期。两套首条分别 61、72 秒，超过脚本单次 60 秒限制。
离线录制单条允许 300 秒，使用相同双消息，记录完成后才回放。开发中两句转述对照也曾被同时送审。
脚本实际使用自选提供商，批量和生成配置不同，不能据此推断日常精度或延迟。
