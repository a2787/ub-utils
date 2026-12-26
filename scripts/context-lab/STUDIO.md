# 这话说的是谁 · 本机试验台

OB-AI-030 · 2026-12-26。独立于用户脚本，维护者在界面、运行条件或验收变化时更新，限 8 KiB。
模型有时把一个人的拒绝当成另一个人的态度。也有时选对了人，却把对作品的批评理解成了羞辱。
试着把同一句弹幕放在两种场景里读，看看哪一步出了错。

只比较合成例子和自己编的文字。模型看不到画面、字幕或说话人的真实关系，不保证判断正确。选择的片段只代表一次文本推断，不能用来确认用户身份或处罚。对照方法和数据见[同句三境](TARGET.md)。

## 两种打开方式

**看例子**。在仓库根目录运行下方命令。只需要 Node.js 20 以上，输出路径必须是新文件。用浏览器打开，断网可用，无需权重或账号。

```sh
node scripts/context-lab/studio.cjs build studio.html
```

1. 先看第 1 句“这破风箱趁早扔了吧”。A 的修复课需要更换损坏的鼓风器。B 里有人用这个词嘲笑讲解员。再换成 A / C，C 里那个人和一台坏风箱同时出现。这时你还确定他指谁吗？
2. 点「看模型选了哪句」。依次看只读原话、读完整背景、按原序与换序各选一次、只给选中那句时的结果。重排位置都换回原编号。模型选不到或两次答案不同时暂缓。标为「请人看」也可能是错的。
3. 点卡片中另一条原文，比较它单独作为背景时的判断。点「撤回试选」恢复。再点「看出题依据」，看看找错对象和语气误判能不能分开。这里展示 029 的 54 句交叉题，每句有三种场景。没有把 54 条不同长度的独立题硬配成同句。
4. 2B 与 4B 只切换这两套录制。所有背景、参考和录制都在单页中。示例不含真人材料，也不能代替[独立盲读](BLIND.md)。

**自己写**。已按下节备好 Windows 本机资源后，双击 [Open-Studio.cmd](Open-Studio.cmd)。它会启动隔离的浏览器窗口，专用模型是 2B。也可以在仓库根目录运行下方任一条命令。4B 占用更多本机资源。

```sh
node scripts/context-lab/studio.cjs open 2b
node scripts/context-lab/studio.cjs open 4b
```

先选一对场景，再点「自己写」。当前两栏会按左右复制到试写 1、2，可直接改写。每栏 1 到 3 句，用换行或中文句号分开。每句最多 95 个 UTF-16 单元，原话最多 80 个。不支持不可见控制符和同侧重复内容。过长、无法识别或缺分数时不会返回默认判断。

点击「在本机对照」才会运行模型。同一对照内相同请求只做一次。**编辑区固定使用启动时选的模型**，与例句里的切换无关。原句和两栏背景都与当前例句相符时，结果会标明与**同款**录制是否逐项相同，指出哪项不同。相同输入在不同硬件、调用顺序或缓存下可能给出不同结果。
输入改变、清空、切换模式会取消旧结果。关闭试验窗口也会请求停止。程序会等进程退出，未能确认释放时阻止新的对照。回到例句清空编辑器，不会保存草稿。

## 本机资源

使用已有的 [项目依赖](../../package.json) 和桌面 Chrome。仅本机试写需要 Windows x64 的固定 CPU 版、PATH 上的 Node.js 和 64 位 Python 3（标准库）。本机使用 Node 24、Python 3.13 和 playwright-core 1.62.1。请使用自己信任的程序和本地目录。
从[量化语言模型](README.md#量化语言模型)列出的修订取得对应 GGUF 与 llama.cpp b13712 Windows CPU 压缩包，独立核对来源、许可和摘要。保持包内 DLL 与执行文件同级，不混入其他版本。默认目录如下，模型按需准备。

```text
out/context-work/local/
├── llama-b13712/
│   ├── llama-server.exe
│   └── 同包动态库
├── Qwen3.5-2B-Q4_K_M.gguf
└── Qwen3.5-4B-Q4_K_M.gguf
```

自备目录时在命令末尾附上根目录的本机绝对路径。入口不下载、不安装、不启动已有服务。会先核对[文件摘要](studio_assets.cjs)及模型摘要，缺失、替换或额外 DLL 都会阻止推理。
遇到通用失败提示，请从资源目录、文件摘要、可用内存、输入长度依次排查。先关闭自己的调试记录选项再使用。工具不会主动修改你的系统配置。

## 隔离与验证

[页面](studio_ui.cjs)只把输入当文字。编辑器在无持久化资料的隔离窗口中运行，不需要浏览器调试端口。
[本机程序](studio_host.cjs)只接受文本和两个场景，串行运行一次性子进程。推理限于 127.0.0.1 随机端口，临时访问凭证不下发给页面。无用户脚本桥接，无名单、后台学习、遥测或导出，应用不把输入写入日志或文件。请勿粘贴私人对话。这些约束不能排除操作系统、调试器、输入法或其他程序产生的痕迹。

[守护进程](studio_guard.py)先把自己放进独立的 [Windows 作业对象](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)，再创建模型进程。只持有这次作业的句柄。宿主管道断开时结束本次任务，守护进程异常退出时也有[最后句柄关闭即终止](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_limit_information)约束。不能建立隔离时不启动模型。没有按进程名清理其他服务的逻辑。
每个请求先连接回环地址，用 [Windows TCP 表](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable)在本机核对本次已连接的端口对和[服务端 PID](https://learn.microsoft.com/en-us/windows/win32/api/tcpmib/ns-tcpmib-mib_tcprow_owner_pid)，只向主程序返回该连接的核对结果。未通过时不发送 HTTP 头和内容。进度通知随关闭中止，8 秒无应答即结束推理。

```sh
node --test scripts/context-lab/studio-host-test.cjs scripts/context-lab/studio-runner-test.cjs scripts/context-lab/studio-test.cjs
node test/context-studio.cjs studio.html
node test/context-studio.cjs --local 2b
node test/context-studio.cjs --local 4b
node test/studio-process.cjs --local 2b
```

前两条仅用合成材料、录制和测试替身。最后三条会使用对应的本机模型，核验 PID 和原回环端口。最后一项另测三个独立 fork，分别让宿主自行退出、在加载中或首个结果后直接结束测试宿主，后两种不依赖 JavaScript 退出钩子。例行回归不调用真实模型。

## 2026-12-26 本机核验

`structure regression`　18 项宿主与进程测试、回放 648 侧和 1944 次改选通过。切换模式、交换背景或改写时，先前结果会清除。7 种窗口宽度均可读。测试替身在换序后主动更改字段，界面能按侧列出变化，改写后取消对照。

第一题 A / B 在本机实际试写。2B 两侧均与录制一致。4B 两侧选中句、完整判断和逐句判断相同，但两侧共用的「只读弹幕」从保留变成待定。重复单独计算两次均为待定，无法仅从这组观察确定原因。两款模型都核对了实际结果、界面和进程。正常结束、主动取消、关闭和 2B 的三种宿主退出测试均核实对应 PID 已消失并能重新绑定原端口。以上仅验证这一台电脑和合成输入。
