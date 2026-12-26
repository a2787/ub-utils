# 离线语境工具包

OB-AI-033 · 2026-12-26。语境实验维护者在入口、文件或验收变动时更新。上限 8 KiB，旧交付记录归入维护索引。

[下载首版（约 1.3 MB）](https://github.com/a2787/ub-utils/releases/download/v0.65.2/OmniBlock-Lab-v0.65.2.zip) · [工具源码 eb9da47](https://github.com/a2787/ub-utils/tree/eb9da476efe3ad9b0dbca8fad545419ff6d15719/scripts/context-lab) · [脚本另见安装说明](../../README.md)

文件大小 1336281 字节。将下载文件的 SHA-256 与下列完整值核对，Windows 可运行 `Get-FileHash -Algorithm SHA256 .\OmniBlock-Lab-v0.65.2.zip`。它对应下列工具源码提交，和同名脚本标签的提交不同。复现首版时，请用完整仓库的一份新检出，先运行 `git switch --detach eb9da476efe3ad9b0dbca8fad545419ff6d15719` 再按下文构建。

```text
e0d95500ebe1dd0450e526da47985c5e7c32c5b60f8763c455ef726633957fa1
```

## 先用一分钟试试

将文件全部解压到同一新目录，用桌面浏览器打开 `index.html`。无需启动服务、安装脚本、注册、购买模型或填写密钥。首页只用 CSS 切换合影、告别和停电三个场景。先对“你可真会挑时候”作出自己的判断，再换场景。

**打算独立盲读时，先选一卷。** 一些回放与盲读使用相同的材料。做过同组其他版本就不算第一次见题。题目含虚构的攻击性话语，可以跳过或关闭。选择只在当前页，按需导出，刷新、离开或关闭可能丢失。题键能与公开原题对照，答卷可能透露你的偏好。保留在本机，不随问题报告、截图或仓库提交。

## 读哪一页

| 先问自己 | 页面 | 在里面试什么 |
|---|---|---|
| 应该复核吗？我想看吗？ | [blind.html](BLIND.md) | 独立回答两个问题，可用键盘作答。无预置答案 |
| 这话是在说谁？ | [studio.html](STUDIO.md) | 改选背景里的一句，找出指代错和判断错 |
| 这句夸奖听起来对吗？ | [pragmatics.html](PRAGMATICS.md) | 换发言或场景，批评失约与拿人取乐分开看 |
| 关键画面已过去怎么办？ | [timeline.html](TIMELINE.md) | 先试选，再把关键一幕换走，看模型会不会硬选 |
| 上一条弹幕能当上文吗？ | [danmaku.html](DANMAKU.md) | 遮住原话、移错背景，比较四种办法 |
| 多读上文一定更好吗？ | [context.html](README.md) | 对照逐条、整组结果，切到误判例子 |
| 怎样少翻几屏？ | [reading.html](READING.md) | 按两种目的重排，拿掉自己已选的例子再比 |
| 哪些话值得分开保留？ | [echo.html](ECHO.md) | 比较改述、反对、补充和换对象，倒转次序再查 |

表中链接是各页的使用与研究记录。离线包里用浏览器后退回到入口。模型判断来自固定合成录制。调换选项或举例时可复算已有材料，不向外发请求。题目、参考与解释由模型辅助编写，保留有争议和未达到预设的结果。不能凭它们证明真人共识或线上效果。安装版授权、更新和名单相互独立。

## 维护者复现

从完整的 Git 检出目录执行。默认使用当前提交，也可以在 build 命令末尾给出完整的 40 位来源提交。源码、录制和许可证必须相同。使用空闲的新路径，命令不会覆盖原目录或 ZIP。构建只需要 Git 和 Node.js，建议 Node 22 或 24。以下示例目录名为 `Demo`。

```sh
node scripts/context-lab/kit.cjs build Demo
node scripts/context-lab/kit.cjs verify Demo
node test/context-kit.cjs Demo
python -B -X utf8 scripts/context-lab/verify_kit_test.py
python -I -S -B scripts/context-lab/verify_kit.py Demo.zip Demo
```

- 构建器直接调用固定渲染器，不扫描用户目录打包。只收 9 个 UTF-8 HTML、GPL v3 许可证 `LICENSE` 和 `SHA256SUMS`。最后一项按固定顺序列出前十项的 SHA-256、小写十六进制、两个空格、文件名和 LF。每项最多 8 MiB，合计最多 24 MiB。ZIP 使用 STORE，时间统一为 1980-01-01 零点。重新构建时来源提交也要一致。
- verify 根据入口内的源码提交重建，再核对每个文件和 ZIP。验收下载时，可把下载到另一位置的 ZIP 路径加在 verify 命令末尾。Python 只需标准库，逐字节比对目录、各头部、校验和、顺序和内容，不解压。最后可加一项独立取得的预期 ZIP SHA-256。两边来自同一份下载只能说明一致，不能证明来源。先核对可信的发布记录。
- 浏览器验收用本项目原有测试环境。禁止外连，只打开按字节核验的文件，核对两种入口的布局、键盘、后退和各页的单独回归。盲读导出只用合成回答。发版后回下载，核对 ZIP 并按清单逐项比对。实际源码与摘要见[当前状态](../../docs/maintenance/CURRENT.md)。

## 本机可编辑入口

使用[分类试句](README.md#可编辑的-bge-试句页)、[排序](READING.md)和时间线各自的本机生成器。三个独立 HTML 含本机模型及相关组件，请勿放进公共目录或作为公开附件。一次只开一个。入口在公共目录旁创建，和这三页放在同一层。仅链接同层的文件名，另提供两个 Windows 启动器的文字说明，不会自动运行任何程序。

```sh
node scripts/context-lab/timeline_replay.cjs local assets timeline-local.html
node scripts/context-lab/kit.cjs home home.html Demo local.html my-reading.html timeline-local.html
node test/context-kit.cjs Demo home.html Demo local.html my-reading.html timeline-local.html
```

自拟时间线需一条短评、三段说明，可加一个替换片段。短评上限 80，每段上限 95 个 UTF-16 单元。仅用 BGE 和单字相似度，不运行语言模型问答。在页面清空、改写或放弃后，旧结果均不得回填。独立核验用 `node test/context-timeline.cjs --local timeline-local.html <文件的64位小写SHA-256>`。浏览器只检查本机入口中三条私有路径的指向，权重页须用各自的命令验证。试写对照和固定回放互不混用。不要在示例里输入真实资料。
