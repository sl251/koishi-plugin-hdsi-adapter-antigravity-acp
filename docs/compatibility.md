# 兼容性与路由归属

| 任务 | 路由和实际行为 |
| --- | --- |
| 单人文字私聊主叙事 | 同一账号、同一机器人、同一登记私聊端点命中专用 ACP agent。ACP 聚合正文并交给 HDSI 处理完整决策。 |
| 消息投递、故事状态、记忆和待办 | HDSI 校验、事务落库、账本回执、逐泡延迟及计划执行。 |
| 结构修复 | HDSI 有可用常规主模型路由时，原有整稿结构修复可再发起一次叙事。符合条件的修复请求继续走 ACP，每次使用新会话。 |
| ACP 失败或取消 | 适配器返回分类错误。HDSI 根据自身设置排期 `narrative-retry`，该到期阶段归常规模型。HDSI 重试关闭时，失败回合保留已落库的入站消息并等待下一条用户消息。 |
| 其他用户、群聊、跨端点或多人剧本 | HDSI 的常规模型路由及故障转移。现有故事包含其他已登记参与者时，绑定用户的私聊也回到原路由。 |
| 自动推进、后台主动联系、对话后续、到期意图 | HDSI 常规叙事器。由原投递和调度策略确定是否实际联系。 |
| 压缩、日程审查、时间导演与长线指导 | HDSI 的独立 compactor 与对应侧任务。 |
| Embedding | HDSI 的独立 embedder。无可用向量供应商时继续按宿主规则退化。 |
| 识图与原生音频 | 原始媒体由 HDSI 默认供应商处理。识图 sidecar 生成的短文本观察可作为宿主快照的一部分进入 ACP。 |
| Alter、模型自检、考据、世界播种、贴纸 | 原 Alter 侧路、自检路由或 HDSI 内建任务专用实例。主动开启模型自检会按 HDSI 原规则调用常规模型。 |
| 允许即时网页观察的私聊与启用模型特化的配置 | 由常规模型处理。前者可在 HDSI 内查阅后重写，特化提示词解析由宿主实现。 |

- HDSI 模型中心继续显示常规模型连接。ACP 选模、超时及诊断在适配器配置和日志中查看。ACP 使用提示约束 JSON。HDSI 原服务商的 JSON mode、采样参数、token 账单、模型响应采样和首泡提前投递适用于常规供应商路径。官方 CLI 自行记账。
- 常规模型完全留空时，绑定私聊仍可使用 ACP。原有静默路由会承担其余请求。HDSI 的结构修复、逐泡延迟和模型中心就绪判断依赖其常规主路由，联机验收使用了已配置常规路由的形态。
- HDSI 1.0.1 的 `NarrativeRequest` 无 AbortSignal。适配器可按期限、绑定用户指令或插件卸载取消。旧稿淘汰由 HDSI 的过期检查完成。
- Windows 实机验证常规退出、取消与超时。系统强杀 Koishi、或者 CLI 父进程先行异常退出并丢失 Windows 后代树关系的情形，尚未验证。[验收范围](validation.md)
- Google 条款第 6 条允许通过 ACP 和官方支持接口使用未修改的 Antigravity agent，同时限制裸模型代理及共享个人权益。本版以专用叙事 agent 执行账号所有者当轮任务。访问边界由单一私聊绑定和 HDSI 的端点检查落实。[Google 附加条款 §6](https://antigravity.google/terms/) · [Google FAQ](https://antigravity.google/docs/faq/#can-i-use-third-party-software-such-as-hermes-openclaw-opencode-or-claude-code-with-my-antigravity-account)
