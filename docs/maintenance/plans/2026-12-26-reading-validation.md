# 2026-12-26 合成语境实验验收归档

只读。原 CURRENT 的三节记录，保留原日期、原数字和限制，只调整相对链接。后续状态见[当前记录](../CURRENT.md)。

## 2026-12-26 阅读目的与独立试写

- `structure regression`　OB-AI-031 在编题前提交[排序方案](../../../scripts/context-lab/READING.md) `e426c57`，5 项人工合成反例验证了换标不改模型输入、举例的分母、位置、记录和重抽。尚无读者结论。
- `structure regression`　OB-AI-030 的人工进程替身在旧实验启动器中复现权重核对期间取消仍调用启动一次。独立试验台改用单独的[交互启动器](../../../scripts/context-lab/studio_runner.cjs)，13 项输入、取消和退出替身测试通过。旧研究运行方法保持冻结。
- `structure regression`　OB-AI-030 另用人工替身复现进度无响应无法结束、重复编号重跑，回环占用测试在只核服务响应时会收到人工试句。改为带取消和限时的通知、递增序号，每次请求先核实连接所属进程。占位服务现在收到 0 字节，18 项宿主与进程测试通过。
- `structure regression`　OB-AI-031 三组分别编题，216 条新发言和 36 句目的在 `b252d43` 封存，6 项数据与排序测试、3 项本机编辑解析与页面生成测试通过。见[阅读目的实验](../../../scripts/context-lab/READING.md)。
- `structure regression`　OB-AI-030 [同句试验台](../../../scripts/context-lab/STUDIO.md)。按文中命令在 Windows 核对固定页（123567 字节，SHA-256 `1f2b11038b7ab71ba3c59389862cc1fe537dadf312daf622e0226ee0f155c564`）和本机试写。648 侧判断、1944 次手选、7 种宽度通过。2B 和 4B 的完成、取消、关闭及 2B 意外退出均确认本次 PID 和端口已释放。首题 4B 单句从录制的保留变成待定，页面已能逐项报告同款录制差异。复演不保证完全相同。
- `structure regression`　OB-AI-031。首轮按[阅读目的实验](../../../scripts/context-lab/READING.md)的命令核对固定页（64546 字节，SHA-256 `4d89c34fea1aeed33bea7422a8c36e9369e9c9dc0577b28a329e447c2046a484`）。初排前四符合目的的位置单字 106/144、语义 119/144，净增 13 个位置，弹幕仅净增 1 个。排除正反例后同分母下，语义排序举例前 1824/2304、举例后 1845/2304，话题配对区间含零。未达到扩大试用的联合条件。
- `structure regression`　本机 BGE 试读在浏览器与 Python 间重算 3024 个整数，26 个相差 1，36 个初排和 576 种举例的完整顺序均一致。自拟输入、撤销、结果过期、清空和窄屏回归通过。固定页无网络依赖，含模型的自拟版仅在本机。三项实验不涉及安装脚本。
- `structure regression`　OB-AI-031 封包前复现三个问题。举例后的目的提示仍比较全组，带上文 180 单元回填可能超长，错误张量经展平仍能给出排名。另补离页释放。修复后 20 项本机组件测试通过，提示全 576 种组合重验。**最终固定页** 64736 字节，SHA-256 `5bb35443a37e8128182fb6bd2a6174bf9368cd915f536e081a6e48f188b2abb0`。自拟页重新验证与上条顺序相同，180 单元带上文可原样往返。模型权重和计分未改。
- `structure regression`　原试句工具共用本机张量读取，`node test/context-local-page.cjs <本机页> <摘要> --all` 复核 312/312 与封存输出一致。所有研究合成反例 `node scripts/context-lab/check.cjs` 134 项、`node test/ai-context.cjs`、维护与发布工具反例通过。
- `blocked`　没有访问逐站页面、收集真实弹幕或获取真人阅读反馈，合成结果仅代表这批题。

## 2026-12-26 同句三境

- `structure regression`　OB-AI-029。[独立方法](../../../scripts/context-lab/TARGET.md)已定稿，8 组 Node 反例和 4 组 Python 合成单测通过。2B 在旧题上可分步定位并按句复核，也观察到顺序改变导致的分歧。无产品改动。
- `structure regression`　方法提交 `3645b0c` 后另编 18 组九格、54 条配长题，9 项 Node 检查通过。旧题、同文、类别、位置和去标注回放已核。每模型 1530 个待录制输入。
- `structure regression`　OB-AI-029 在 `b7d119e` 题库上完成两种模型各 1530 次和三种辅助定位。运行 `node scripts/context-lab/target_score.cjs` 与 `node scripts/context-lab/target_links.cjs --json` 可复算。完整背景改为两次定位一致后只读一段，交叉题 2B 从 64 到 63、4B 从 62 到 69，各 162 条。4B 最终正确定位 157 条，其中 90 条仍判错。独立配长题分别从 30 到 23、18 到 15，各 54 条。两种方法均未达标。10 项对照测试通过，继续保留例句和错因。

## 2026-12-26 弹幕指向和立场

- `structure regression`　OB-AI-027。[独立离线实验](../../../scripts/context-lab/DANMAKU.md)将已有的 444 条弹幕转为开发数据。折外选轮已固定。新增 216 条合成题，五路输入去重为 924 个，题库先于首次推理封存。没有改动发布脚本。
- `structure regression`　开封前复核发现 027 的 18 条短句应审与 18 条待定可由句长分开，不能据此推出学会语境。冻结程序比预设文字多一项对照否决。独立检查 `dm_audit.cjs` 分开报相对指标、对象对照和原合并结果。已验证错配背景持平的反例。OB-AI-029 另设同句与同长对照。
- `structure regression`　OB-AI-027 终测。四种方法共 3696 次本机推理。对象题 24 组各有 4 格，四种方法均无整组全对。忽略无关干扰时，直接问答减少 11 条误送，也少找回 17 条。三种新方法均未满足相对目标，原问答也不适合自动处理。
- `structure regression`　OB-AI-028。仓库根目录 `node scripts/context-lab/dm_replay.cjs danmaku.html` 生成单页，140592 字节，SHA-256 `e8654ec3bbf04cf0376bc5c4c2aa5810f76d760ba05ddc3cf225e48e51ad105c`。用 `node test/context-danmaku.cjs` 和传入成品路径两种方式核对 216 条、3456 组对照、275 个筛选定位和 144 个同组搭配。覆盖 320、390、768、940、1280 像素，未观察到外连、下载、存储写入或页面异常。选择留本页，独立于脚本，回退仍可用 0.65.0 两份附件。
- `structure regression`　`node test/ai-context.cjs` 已纳入第三份回放。`node scripts/context-lab/check.cjs` 89 项，Python 三组单测 7、7、6 通过。只用合成数据。无真人答卷，OB-AI-027 余项及逐站观察仍为 `blocked`。
