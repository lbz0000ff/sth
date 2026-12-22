# 一条主对话能否直接复用 DeepSeek Super-agent 的任务路由？

审计版本为 [deepseek-ai/dsh-superagent-prototype 8c32a9d](https://github.com/deepseek-ai/dsh-superagent-prototype/tree/8c32a9dc5d72c033816c6a8110b37f40cf94fba4)，本地个人 Agent 对照版本为 71b703f。上游 README 明确区分了文章设想、内部系统和开源版本。本文只对公开源码做判断。

## 路由实验

用 Node 24 在本项目根目录执行，参数指向已检出的上游仓库。脚本检查 HEAD，直接导入上游 Intake 和 followupOwners，用内存对象代替数据库，记录 addInput 和 wake 调用。使用干净、可信的源码目录。

```powershell
git clone https://github.com/deepseek-ai/dsh-superagent-prototype.git ../superagent-study
git -C ../superagent-study checkout --detach 8c32a9dc5d72c033816c6a8110b37f40cf94fba4
node --experimental-transform-types research/superagent/probe.mjs ../superagent-study
```

固定同一人类消息 C，改变传入的订阅关系。每组重复提交一次相同事件 ID，第二次均返回 duplicate。

|预置关系|收到输入的任务|负责判断追问的任务|进入 Eval 队列|
|---|---|---|---|
|A、B 普通订阅|A、B|A、B|否|
|A、B 仅上下文订阅|A、B|无|是|
|仅 B 普通订阅|B|B|否|
|无订阅|无|无|是|

实验没有运行模型、实际 Worker、GitHub 或飞书。第三组由测试预先指定 B，不能据此推断系统能从自然语言中选出 B。wake 被调用也不意味着启动新模型回合，存活工单上的 wake 会直接返回。

## 源码阅读顺序

以下相对路径均指向上游快照。

1. **事件归属**。src/core/intake.ts 19–60 按事件 ID 去重、检查监听范围、按工单 ID 合并多个线程的订阅。src/core/model.ts 75–87 排除仅上下文、已退回、已重新入队等情况。src/core/part.ts 40–47 记录退回理由，最后一个负责人退回后才重新评估。src/core/tickets.ts 234–265 负责输入入账和唤醒。人主动停止的任务有单独保护。
2. **是否接单**。src/core/evals.ts 70–155 在同一主线程上批处理，结合 src/policy.ts 170–212 对来源、发言者、明确请求和推断请求分级。Agent 在候选卡上作决定，规则仍参与校验。进 Eval 不等于执行。
3. **继续执行**。src/executor/dsh.ts 23–26、440–468 将 Session 绑定到工单。已有首次派工记录时只送增量信息，否则重新提供任务说明和原始事件。prompts/work.md 22–25 要求核查原始上下文，路由摘要不能扩展用户要求。
4. **恢复**。src/executor/dsh.ts 524–535、src/core/assignments.ts 83–91 结合报告状态和最近输入投递时间决定保留状态还是重新派工。已报告 waiting、ready、blocked、failed 且没有同一时间或更晚投递的输入时保留状态。src/executor/dsh.ts 629–655 的超时处理针对空闲 Worker 的后台工作，不能推断存在文章设想的独立外部 Watchdog。
5. **汇报与投递**。src/app/notices.ts 107–128 过滤普通 progress，分离待人处理事项和结果，最多内联 600 个 JS 字符串单元。src/app/delivery.ts 15–85 用请求 ID、历史和收件箱去重。src/app/effects.ts 42–65、130–145 持久化待执行动作。src/app/outbox.ts 26–50 先发送再记成功，崩溃窗口需要渠道侧幂等支持。内部汇报、渠道发送成功和用户已读是不同状态。

## 个人 Agent 的最小实验

本地 personal-agent-bundle/host.mjs 156–162、268、309、419 和 tools.mjs 84 起已有任务账本、子会话、通知回执与用户已读状态。先复用现有 task ID，在主消息上记录可选的目标任务和引用依据。避免把主会话 ID 当作所有工单的订阅键。

第一轮只记录路由预测，不改变真实派工。按时间回放，输入只能看到当时已存在的消息。记录候选、选择、原因、是否建议澄清和实际会收到内容的任务。把自动识别和有明确引用的样本分开计分。

|测试输入|预期行为|需要防止的错误|
|---|---|---|
|A、B 在运行，用户闲聊 C|只进入主对话|任何 Worker 收到 C|
|引用 B 的原消息补充约束|只追加给 B|新建重复任务或送给 A|
|A、B 都可能适用，“把那个停了”|先澄清|猜测目标并终止任务|
|B 完成时主对话正在回答 C|结果卡可见，C 正常结束|插入 B 的长输出或将通知等同已读|
|B 完成后重启，接着问它的依据|从 B 原结果或会话取证|重复执行 B|
|外部写入成功后进程崩溃，未写回执|先查外部结果，无法确认时暂停|重复发消息、提交或下单|

先统计错误投递、漏接追问、重复副作用、无关打断以及额外模型调用。保留现有重启标记 interrupted 的默认行为，直至具体工具具备可验证的恢复策略。
