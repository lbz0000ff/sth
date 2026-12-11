# 个人 Agent P0

安装在个人 DSH 的 Web profile 后，从已固定的 **个人 Agent 主对话** 进入。
可以要求主 Agent 在后台派发任务，稍后凭任务 ID 查询结果或取消尚未完成的任务。
Worker 使用独立会话和仅供阅读的文件工具。任务记录包含 Worker 会话 ID，完整输出可从该会话追溯。

任务结束后，结果存入个人 DSH Home 的任务账本。下一轮主对话收到简短的状态通知。
完成通知的收据来自主会话的持久日志。宿主崩溃时仍未结算的任务标记为中断，避免未经核对就重跑。
重复提交使用同一显式请求键时返回原任务。

## 手工话题状态

编辑个人 DSH Home 下的 `personal-topics.json`。每次主对话收到新的用户消息时读取该文件，保存后下轮生效。示例：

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

只从当前用户消息匹配别名。未匹配或同时匹配多个话题时不注入。同一份快照在当前未压缩的上下文中只追加一次，修改内容或版本后可重新注入。压缩结束后，下一次明确提到该话题时可以重新补入当前快照。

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
| `web.host` / `web.port` | DSH Web 实例的监听地址和端口。 |

相对路径以配置文件所在目录为基准。通过 `PERSONAL_AGENT_CONFIG` 可选择另一份配置。
本机配置文件和示例中的数据目录已被 Git 忽略。自定义数据目录宜放在 Git 工作树之外。

在项目根目录执行 `node personal-agent-web.mjs` 可前台运行个人 DSH，默认不打开浏览器。
Windows 可通过 `tests/restart.ps1 -OpenBrowser` 后台启动并保存测试所需的启动日志，
也可以用 `-Config` 指定配置文件、用 `-Port` 临时覆盖端口。
三个入口使用同一份配置，启动时将 `DSH_HOME` 和 `DSH_PERSONAL_WORKSPACE` 传给 DSH。
首次部署仍需在个人 Web profile 中安装此 bundle。

ACP 检查和委派分别使用项目根目录下的 `node personal-agent-acp.mjs --check` 和
`node personal-agent-acp.mjs "要委派的任务"`。

### 回归验证

`tests/smoke.mjs before-restart` 向个人实例派发一条合成任务，并确认结果先于通知写入。
从 PowerShell 运行 `tests/restart.ps1` 只重启个人 DSH，再运行
`tests/smoke.mjs after-restart` 和 `tests/smoke.mjs replay-request` 检查恢复和去重。
两个 Node 脚本通过已验证的本地 DSH API 工作，测试记录放在独立的个人 Home 中。

`node tests/smoke.mjs topics` 在固定主会话中串行比较空目录与手工话题状态，并写出 `personal-agent-topic-benchmark.json`。测试会使用空的手工话题目录，结束时清除测试条目。报告分别记录主会话每轮和独立 Worker 的模型用量。两轮共用会话，后跑的一轮拥有更长的历史和不同的缓存热度。
