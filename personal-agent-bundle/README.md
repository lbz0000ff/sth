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

运行 `tests/restart.ps1 -OpenBrowser` 可启动个人 DSH。默认监听 `127.0.0.1:4381`，也可以通过 `-Port` 指定可用端口。

`tests/smoke.mjs before-restart` 向个人实例派发一条合成任务，并确认结果先于通知写入。
从 PowerShell 运行 `tests/restart.ps1` 只重启个人 DSH，再运行
`tests/smoke.mjs after-restart` 和 `tests/smoke.mjs replay-request` 检查恢复和去重。
两个 Node 脚本通过已验证的本地 DSH API 工作，测试记录放在独立的个人 Home 中。

`node tests/smoke.mjs topics` 在固定主会话中串行比较空目录与手工话题状态，并写出 `personal-agent-topic-benchmark.json`。测试会使用空的手工话题目录，结束时清除测试条目。报告分别记录主会话每轮和独立 Worker 的模型用量。两轮共用会话，后跑的一轮拥有更长的历史和不同的缓存热度。
