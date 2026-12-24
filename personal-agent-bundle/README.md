# 个人助手

浏览器默认进入固定的主对话。顶部的 Console 头像会随工具调用改变表情，向上阅读历史时缩小。点击头像查看助手状态、后台任务和待确认的备忘。左上角可展开菜单，桌面还可从左侧图标直接进入搜索、后台任务、话题备忘录、工作台和设置。宽屏可以并排看资料和聊天，手机上的任务和话题从底部展开。设置里可修改称呼、配对设备或切换配色，默认使用「清爽晴空」。

工作台保留 DSH 的文件、终端、设置和执行记录。点“个人对话”可返回原来的阅读位置。误归档后再次打开会恢复原会话。如果已建立的主会话文件丢失，服务会报错，需先从备份恢复。

Windows 在项目根目录执行 `pwsh -File .\personal-agent-bundle\Open-PersonalAgent.ps1`。它检查本机回环地址和启动器记录，复用已运行的服务并打开登录页。若端口空闲，则启动配置好的个人服务。仅检查运行状态可加 `-CheckOnly`。启动日志含本地登录信息，请勿外发。

点击放大镜或按 `Ctrl + Shift + F` 查找主对话中的文字。每轮最多显示一条结果，优先显示用户原话，点击即可回到该轮。查找范围包括用户消息与助手最后一条消息的文本，跳过上下文注入、工具参数和思考内容。结果按时间倒序显示，每页最多 20 轮。查询在当前主机内完成，不会提交给模型。任务和话题各自达到五条记录后会出现独立搜索框。

## 联网与定时

主对话可以直接读文件和图片、查找文件、搜索文本、联网搜索和阅读网页。联网搜索需要 DSH 配好搜索服务。需要核实时，可以说“帮我查一下成田机场到秋叶原的路线，简短回答并附官方来源链接”。生成时页面会提示正在使用的工具，详细调用见工作台。请避免把隐私信息放进联网查询。主助手没有命令执行和文件写入工具。

可以说“三小时后提醒我整理行李”或“每天北京时间 09:00 提醒我看日程”，再让助手列出、暂停、恢复、修改或取消提醒。助手只能管理自己在这条主对话里创建且仍指向这里的计划。到点由本机 DSH 唤起主对话，可能产生模型费用。请保持电脑唤醒、服务运行。提醒显示在会话里，暂不支持手机系统推送。

## 让助手在后台做事

打开任务详情，在“补充要求”里输入新要求。运行中的任务点“追加要求”，已完成的任务点“继续任务”。也可以在主对话里明确指定之前的任务，让助手通过 `personal_task(action=followup, task_id, task)` 续接。追加成功只表示原 Worker 已接收消息。它在后续步骤处理要求，复用原会话和任务卡片。任务已取消时无法续接。原会话丢失时不会自动创建替代任务。

Windows 隔离测试可运行 `node personal-agent-bundle/tests/isolated.mjs continuity` 和 `node personal-agent-bundle/tests/isolated.mjs worker-ui`。前者验证相同会话在运行中、完成后和宿主重启后的行为，后者通过浏览器操作任务详情。两者使用模拟模型。

试着说“帮我在后台整理项目 README 中的部署步骤，我想继续聊别的”。任务状态会出现在发起消息下方，也可从左侧菜单查看。完成后，在线页面会收到轻提示。点“稍后查看”只收起提示，打开可见的结果详情才会把已读状态同步给其他在线页面。可以取消进行中的任务、跳回发起处，或打开独立的 Worker 会话查看执行过程。结果预览最多 6,000 字，可复制或摘录到话题备忘录，保存前需要核对。旧任务尽量从会话日志定位，无法可靠对应时不显示跳转按钮。

任务状态保存在个人 Home 的账本。未读任务的简短状态会在主对话后续步骤中按批提供给模型，模型接收通知和用户阅读结果分别记账。页面关闭期间不会发送系统推送，也不会为汇报结果额外调用主模型。重启时未结算的任务标记为中断，需核对后再决定是否重做。同一请求键和内容只启动一次，重复使用该键提交不同内容会报错。

如需本机提醒，点“设置”中的“桌面提醒”，主动开启并允许浏览器通知。开关默认关闭，仅在本浏览器生效。网页保持运行且切到后台时，新完成、失败、取消或中断的任务会触发静默提醒，不显示具体任务名和结果。切回页面后可从后台任务列表查看。浏览器或系统可能限制通知，移动端锁屏和关闭页面后的推送尚未接入。

Worker 可以读文件和图片、查找文件、搜索文本、按需抓取网页。网页搜索取决于 DSH 是否配置可用的搜索服务。未授予写文件或执行命令的工具。联网工具会访问外部地址，交代任务时请避开敏感信息。

## 话题备忘录

可以手动新建，从助手回复的书签按钮摘录，或直接说“帮我记住备份计划，每月验证一次恢复”。助手可调用 `propose_topic` 拟稿，最多保留 12 份。核对草稿并点保存后才进入召回目录。旧决定会在更新前展示。点“接着聊”会把触发短语追加到输入框，发出前仍可改动。

每个话题可设 1 至 8 个触发短语，每个 3 至 96 字。只匹配本轮最后一条用户消息，统一全半角和大小写，同一位置优先较长的短语，忽略归属不清的短语。按提及顺序最多选择 3 个话题。快照追加在消息尾部，同一版本在当前上下文里只补一次，内容更新或压缩完成后可再次召回。删除备忘录会阻止未来召回，已经写入历史的内容仍会保留。

目录是个人 Home 下的 `personal-topics.json`，上限 100 条、64 KiB。界面保存时检查版本并通过临时文件替换原文件。若其他页面已改动，请保留自己的编辑内容再重新加载。文件损坏时会跳过召回，避免影响聊天。也可沿用下面的文件格式。

```json
{
  "topics": [
    {
      "id": "local-storage",
      "aliases": ["继续存储方案", "回到存储方案"],
      "version": 1,
      "decision": "第一版使用 SQLite",
      "openQuestion": "是否需要迁移日志",
      "nextStep": "用本地样本验证恢复",
      "source": "用户手工确认"
    }
  ]
}
```

## 在这台电脑验证

### 部署配置

从项目根目录运行 `git submodule update --init --recursive` 获取固定版本的 DSH。
按 DSH 自带 README 安装依赖并构建。把根目录的 `personal-agent.example.json` 复制为
`.personal-agent.local.json`，按设备填写：

| 字段 | 用途 |
| --- | --- |
| `dshSource` | 已构建的 DSH 源码目录。可以使用检出的 submodule，也可以指定另一个相同版本的 checkout。 |
| `dshHome` | 个人 DSH 数据目录。迁移已有实例时应指向复制过来的个人 Home。 |
| `workspace` | 主会话和新 Worker 使用的工作区。现有会话记录的工作目录由 DSH 持久化。 |
| `runtimeMode` | 可选：`auto`（默认，优先使用 `apps/cli/lib/bin.js` 预编译产物，省去 `tsx` 内存开销；缺失时回退源码）、`built` 或 `source`。 |
| `web.host` / `web.port` | DSH Web 实例的监听地址（支持 `127.0.0.1`、`0.0.0.0`、`::` 及局域网/Tailscale 主机名）和端口。 |
| `web.publicUrl` | 可选：对外公布的 `http(s)://` 访问根地址（用于树莓派局域网/Tailscale 手机扫码登录与配对）。 |

相对路径以配置文件所在目录为基准。通过 `PERSONAL_AGENT_CONFIG` 可选择另一份配置。
本机配置文件和示例中的数据目录已被 Git 忽略。自定义数据目录宜放在 Git 工作树之外。

在项目根目录执行 `node personal-agent-web.mjs` 可前台运行个人 DSH，默认不打开浏览器。
Windows 可通过 `tests/restart.ps1 -OpenBrowser` 后台启动并保存测试所需的启动日志，
也可以用 `-Config` 指定配置文件、用 `-Port` 临时覆盖端口。
三个入口使用同一份配置，启动时将 `DSH_HOME` 和 `DSH_PERSONAL_WORKSPACE` 传给 DSH。
首次部署仍需在个人 Web profile 中安装此 bundle。

ACP 检查和委派分别使用项目根目录下的 `node personal-agent-acp.mjs --check` 和
`node personal-agent-acp.mjs "要委派的任务"`。

使用常规 DSH Desktop 中已配置的 Gemini 做独立评审时，从项目根目录运行
`node gemini-acp.mjs "评审提示词"`。脚本在临时 ACP 实例中显式选择
`uuapi-gemini/gemini-4-neon`，使用桌面实例已有的模型配置和凭据存储。
长提示词可用 `--prompt-file`，PNG 截图可重复传入 `--image`。
桌面数据目录默认为 `~/.dsh`，其他位置可用 `--desktop-home` 指定。
如果希望在常规 DSH Desktop 里翻看评审过程，首次从项目根目录执行
`node gemini-acp.mjs --desktop-review --desktop-exe "<Desktop exe>" "评审提示词"`。
后续使用 `node gemini-acp.mjs --desktop-review "下一轮提示词"` 续聊同一会话。
这个模式用安装版自带的 CLI 将会话写入常规桌面版的会话存储。
会话 ID 保存在个人数据目录里的 `gemini-desktop-review.json`。
桌面端若尚未索引外部写入的记录，重新打开桌面端后可搜索会话标题。
需要实地检查个人实例时，在评审命令上加 `--inspect-frontend`。
它通过 ACP 挂载两个只读 MCP 工具，读取当前前端代码并用本机浏览器检查个人 DSH 的回环地址。
浏览器工具可检查桌面和手机布局、滚动及工作台切换，返回结构和尺寸。
如果 Desktop 正打开评审会话并且 ACP 无法恢复，可先正常退出 Desktop，待评审完成后再打开。

### 构建与回归

从仓库根目录运行以下命令。构建使用上面配置的 DSH 源码中的 TypeScript，把 `plugin.jsx`、`console.jsx`、`ui.jsx`、`remote.mjs`、`notifications.mjs` 和 `personal.css` 打包到 `client.js`。改动源文件后重新构建，并重启已关联此目录的实例。

```powershell
npm --prefix personal-agent-bundle run build
npm --prefix personal-agent-bundle test
npm --prefix personal-agent-bundle run test:ui -- mobile dark restart
npm --prefix personal-agent-bundle run test:ui -- long parallel restart
```

界面测试在系统临时目录创建独立的个人 Home 和工作区，运行本机 DSH、模拟模型与 Playwright。Windows 使用 Edge。默认 24 轮，`long` 为 280 轮，`mobile` 使用 390 × 844 视口，`dark` 使用深色，`parallel` 额外验证三项并发任务与通知去重，`restart` 额外检查两次重启。截图保存在测试输出提示的 design-preview 目录。启动日志包含本地登录地址，请勿分享。

从仓库根目录执行 `node personal-agent-bundle/tests/isolated.mjs timers` 可用模拟模型检查真实调度器、重启恢复和到点投递。

### 真模型验证

建议先看[工具升级评测记录](V2-EVALUATION.md)。从仓库根目录执行 `node personal-agent-bundle/tests/isolated.mjs --live-deepseek --probe` 跑前三例，去掉 `--probe` 跑完整的 11 例。脚本使用临时 Home 和工作区，引用本机已有的 DSH 凭据，调用真实模型和联网服务，可能产生费用。结果 `behavior.json` 位于输出所示的 `design-preview` 同级目录。

以下仅在专用测试配置使用，会写主会话并可能产生费用。进入 `personal-agent-bundle`，运行 `node tests/smoke.mjs before-restart`，从 PowerShell 运行 `.\tests\restart.ps1`，再运行 `node tests/smoke.mjs after-restart` 和 `node tests/smoke.mjs replay-request` 检查恢复与去重。

`node tests/smoke.mjs topics` 需要空话题目录。它用四组独立话题按 AB/BA 顺序交叉比较基线和按需召回，输出 `personal-agent-topic-benchmark.json`，分别记录主会话和 Worker 用量。测试仍共享历史，缓存预热和上下文增长会影响结果。离线测试只验证实验逻辑，不能用来推断真实缓存命中率。
