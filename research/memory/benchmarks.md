# Agent 长期记忆评测资料摘录

更新时间：2026-12-13

这份附录只整理公开论文中可核对的评测对象、任务和边界。它不把“召回到了记忆”当作最终目标，而是区分找回、更新、克制使用和最终任务效果。

## LongMemEval

[LongMemEval: Benchmarking Chat Assistants on Long-Term Interactive Memory](https://arxiv.org/abs/2410.10813) 提出 500 道人工整理的问题，问题嵌入可扩展的多轮、带时间戳、任务导向对话历史。它覆盖五种能力：信息抽取、跨会话推理、时间推理、知识更新和 abstention（证据不足时不应凭记忆作答）。

论文提供两种标准历史规模。LongMemEval-S 每题约 115k tokens，LongMemEval-M 约 500 个会话、约 1.5M tokens。作者报告，长上下文模型在 S 设置上会出现约 30%–60% 的性能下降，商业系统在更简单的设置中也只有约 30%–70% 准确率。论文还比较了索引、召回和阅读阶段的设计，发现按轮次保留上下文通常比过度压缩成孤立事实更稳，但事实化表示有利于部分跨会话推理。它建议使用 session decomposition、fact-augmented keys 和 time-aware query expansion。

对我们最有价值的是两个测试项。知识更新能检验“后来明确改口”是否覆盖旧信息，abstention 能检验系统是否知道当前问题根本不需要或没有可用记忆。它的限制也很明确。数据是研究者构造的任务型对话，不能代表真实用户的幽默、含混表达和长期关系。它主要测问答正确率，不能直接测“记忆让原本正确的回答变差了多少”。

## OP-Bench

[OP-Bench: Benchmarking Over-Personalization for Memory-Augmented Personalized Conversational Agents](https://aclanthology.org/2026.emnlp-main.1168/) 专门测“记忆用得太多或用得不合适”。它从长跨度对话历史构造了 1,700 个经过核验的实例，把过度个性化分成三类：

- Irrelevance：当前问题与个人记忆无关，却强行引用。
- Repetition：重复提及用户已经知道、且对当前回答没有帮助的信息。
- Sycophancy：为了迎合用户画像而附和、放大或扭曲回答。

论文比较多个模型和记忆增强方法，结论是引入记忆后过度个性化很普遍，模型会在不需要时仍检索并过度关注用户记忆。作者测试的后处理缓解策略提升有限，有些还会损失正常的个性化效果。

OP-Bench 直接对应 LINAR/Hermes 的 prompt pollution 问题。它提醒我们不能只报 Recall@K、记忆命中率或“回答中提到了用户偏好”。必须增加无记忆基线，并记录无关引用率、重复率、迎合率和“原本答对、注入后答错”的回归率。论文摘要没有公开一个可直接复用的单一总分定义，因此复现时要以论文正文和数据标注协议为准。

## MemoryAgentBench

[Evaluating Memory in LLM Agents via Incremental Multi-Turn Interactions](https://arxiv.org/abs/2507.05257) 提出 MemoryAgentBench，重点是增量多轮交互，而非把整段历史一次性塞进上下文。它把能力分成四类：

1. Accurate Retrieval，找回正确片段。
2. Test-Time Learning，部署期间从示例中学会新行为。
3. Long-Range Understanding，整合至少 100k tokens 的长上下文。
4. Selective Forgetting，遇到矛盾时修正、覆盖或删除旧信息。

公开表格包含多个数据规模。LongMemEval 重构为约 355k tokens、300 道问题的 LongMemEval-S*；电影推荐任务包含超过一千条推荐实例，使用 Recall@5；长程摘要使用 F1 与流畅度评估的组合；FactConsolidation-SH/MH 分别测试单跳和多跳事实判断。它还覆盖文档问答、分类、侦探问答等任务。

它的优点是把“记住”和“持续学习、更新、遗忘”放进一个增量协议。限制是部分任务来自改造后的通用长上下文数据，和个人助手的社会语境仍有距离。Selective Forgetting 也更接近受控事实冲突，不能完全替代对玩笑、假设、角色扮演的识别测试。

## EvoMemBench

[EvoMemBench: Benchmarking Agent Memory from a Self-Evolving Perspective](https://arxiv.org/abs/2605.18421) 是另一个值得跟进的新基准。它用两个轴组织评测：记忆范围为 in-episode 或 cross-episode，记忆内容为 knowledge-oriented 或 execution-oriented，形成四种自演化场景，并用六个子集覆盖知识、工具、网页和嵌入式环境。

它报告知识任务的 answer accuracy，执行任务的 success rate，此外提供 progress score、平均步骤数和所有模型调用的 token usage。论文比较 15 种记忆方法与长上下文基线，指出长上下文基线仍很有竞争力，记忆只有在当前上下文不足或任务足够困难时才更明显地产生收益。检索记忆对知识任务较强，程序性和长期经验记忆更适合结构匹配的执行任务。这个结论对树莓派 Hermes 很重要：不能默认“加一个记忆层”就会提升所有任务。

## 给 LINAR/Hermes 的评测落点

建议把评测拆成两组，分数不能混成一个“记忆准确率”。

**记忆收益组**测试信息抽取、跨会话检索、时间更新、冲突修正、工具任务完成、token 和延迟。

**污染风险组**固定同一模型和同一问题，比较无记忆、只注入相关记忆、误注入候选记忆三种条件。重点记录：

- Memory Precision@K 与 Evidence Coverage。
- Abstention Rate。
- Update Accuracy 与旧事实残留率。
- Pollution Regression Rate：无记忆答对、注入后答错的比例。
- Irrelevance、Repetition、Sycophancy。
- 注入 token、额外调用数、延迟和缓存命中率。

第一批内部数据不必追求大规模。可以手写 50–100 个有明确金标准的回合，覆盖真实偏好、项目状态、后来改口、时间过期、玩笑/假设、完全无关闲聊和需要拒答的情形。每题保留原始对话、候选记忆、最终注入 slate、回答和评分理由。这样才能判断问题出在写入、召回、排序，还是主模型拿到记忆后不会克制地使用。
