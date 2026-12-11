# 架构与维护指南

[维护入口](../AGENTS.md) · [路由与能力边界](compatibility.md) · [验证与复现](validation.md)

适配器实现 HDSI 的 `NarrativeProvider`。它只接手符合条件的叙事生成，主输入是 HDSI 构造的 `NarrativeRequest`，主输出是交回 HDSI 的完整 `NarrativeDecision`。HDSI 仍负责收集上下文、维护故事状态、调度任务、归一化决策、落库和记账投递。

## 从 Koishi 入口追一轮

```mermaid
sequenceDiagram
    participant K as Koishi / OneBot
    participant H as HDSI 1.0.1
    participant A as Narrator adapter
    participant C as Official agy acp
    K->>H: Private event
    Note over H: HDSI also starts background advances
    H->>A: decide(NarrativeRequest)
    A->>A: Check phase, config, owner, and endpoints
    alt Eligible
        A->>C: Initialize, create session, select model
        A->>A: Recheck host snapshot and endpoint
        A->>C: session/prompt (snapshot and current images)
        C-->>A: Text updates and stop reason
        A->>C: Close session and retire process
        A->>A: Recheck snapshot, parse and validate decision
        A-->>H: NarrativeDecision or classified failure
    else Conventional route
        A-->>H: Built-in narrator result
    end
    H->>H: Reconcile and validate, check turn generation, persist
    H-->>K: Deliver and record receipt
```

| 位置 | 责任 |
| --- | --- |
| `src/index.ts` | Koishi 配置 Schema、`interlude` 和 `database` 注入、CLI 可执行文件定位。入口用绝对路径直接启动进程。 |
| `src/narrative.ts` | `bindNarrator()` 安装代理。 `classify()` 选任务，`ownerEndpoint()` 验身份和实际寻址，`compile()` 使用宿主导出的提示编译器。 `assertCurrent()` 检查快照，`parseDecision()` 和 `checkProactiveDecision()` 校验返回边界。Koishi 的三个运行命令也在这里。 |
| `src/acp.ts` | `runAcp()` 执行一轮，`discoverAcp()` 读取会话能力和模型选项。两者共用 ACP SDK 连接、专用 agent 配置和清理路径。 |
| `src/process.ts`、`src/notices.ts` | 前者负责子进程环境白名单、有界等待和进程回收。后者识别 CLI 的带内运行通知，并将传输错误压缩为可公开记录的类别。 |
| `tests/` | 运行实际 HDSI 与 Koishi，使用隔离的 OneBot 对端和 ACP 夹具。 `test:packaged` 验证打包后的入口，`test:live` 独立调用已登录的官方 CLI。 |

## 路由、权限与状态

1. **接线和释放。** 代理在运行时核对 HDSI 版本和原叙事器，绑定原对象的 `analyzeAlter`、`customSideTask` 等委托。原对象承担常规模型路径。释放时取消在途任务，仅当自己仍拥有宿主挂钩时恢复原叙事器。Koishi 应用级运行状态持续到清理结束，配置重载期间同样适用。
2. **两个独立的路由判断。** 先按请求相位、任务开关和宿主能力分类，再验证绑定账号、唯一活跃参与者、用户端点和故事端点。私聊额外比对实际入站批次和出站端点。已禁用的别名也可能关联旧历史，因此同一参与者有多个端点时沿用常规路由。
3. **冻结输入。** 每轮重新用宿主的 `systemPrompt()` 和 `toPromptPayload()` 编译当前投影。启用原生图片时，只读取宿主已加载的当前附件，把匹配的 MIME 和 base64 编成 ACP 图片块。适配器一轮中提交的是这份投影和附件。
4. **复核提交资格。** 发送前和回包后复核接线、端点、故事设置、overlay、游标、连续性和叙事更新计数，并核对已注入事实仍有效且内容一致。HDSI 在自身提交边界按回合代次丢弃被打断的旧稿。适配器的复核与宿主写入之间仍有一个时间窗口。
5. **即时主动联系。** 允许主动联系的 `advance` 只收即时、绑定参与者的 `crossConversationActions` 动作。显式端点须与已授权端点一致。HDSI 1.0.1 在兼容的路径上以 `actionId` 对应剧本发言，再按宿主策略投递。独立的到期计划仍由原叙事器承担。 [宿主限制](compatibility.md)

## ACP 会话与失败分支

每项任务启动独立的官方 `agy acp` 进程，创建空白会话。HDSI 的设定、记忆和事实可以压缩、修改及撤销；保留这个生命周期可以让下一轮只读取最新的宿主快照。模型发现走相同的进程和权限路径，查询会话选项后结束。指定模型须为公布的 ID；切换后检查选项回读。

临时工作目录包含专用 agent 和 CLI 设置。默认自定义项、工具、技能和客户端文件与终端能力受到限制。权限申请被拒绝，工具活动会中止任务。官方 CLI 使用 Koishi 账户的官方登录态。协议对出站 prompt、入站单帧和聚合输出分别设限。正文只接收当前会话的文本，收到正常结束后再解析单份 JSON。日志记录分类错误、阶段耗时、输入字节及可用的上下文用量。 [ACP 协议](https://agentclientprotocol.com/protocol/v1/prompt-turn) · [官方 CLI ACP](https://antigravity.google/docs/cli/acp/)

| 分支 | 后果 |
| --- | --- |
| 路由不合格或相应开关关闭 | 用同一个请求调用原叙事器。 |
| 图片格式、大小或 CLI 图片能力不合格 | 可在 prompt 前降回常规路由。已启动的进程先清理，再复核快照后回退。 |
| ACP 任务忙碌、已发送请求失败、返回失效或决策越权 | 将失败交给 HDSI。由宿主自行安排结构修复或失败后的常规重试。 |
| 手动取消、到期或插件释放 | 中止等待。会话中有在途 prompt 时尝试发送 `session/cancel`，再有界关闭会话、回收进程并清理工作区。 |

Unix 按进程组回收，Windows 按当前存活的子进程树回收。Windows 强杀宿主或 CLI 父进程后的孤儿回收仍缺实测。HDSI 1.0.1 的叙事请求没有向适配器暴露打断回调，宿主丢弃陈旧结果时，已提交的推理仍可能消耗额度。

## 改动从哪里下手

| 要解决的问题 | 先对照 | 验证点 |
| --- | --- | --- |
| 新增路由或媒体任务 | `classify()`、`ownerEndpoint()` 和官方 HDSI 对应请求入口 | 依据真实宿主提供的身份、相位和投递归属路由。分别检查启用、关闭和拒绝后的行为。 |
| 重试、重复推理或陈旧结果 | `decide()`、`assertCurrent()` 和 HDSI 的 turn executor | 分别统计 ACP prompt、宿主记录、平台投递。单独记录宿主发起的结构修复。 |
| CLI 版本、选模或进程故障 | `withAcpSession()`、`cleanProcess()`、`NoticeFilter` | 先用 ACP 夹具复现协议行为，再在最终包上观察官方 CLI 结果。 |
| 会话复用或性能 | `compile()`、`runAcp()` 和验收耗时 | 分别测量启动、推理和清理。只有能证明宿主修改、压缩与撤销后仍有正确的上下文，才适合尝试复用。 |
| 升级宿主 | HDSI 版本检查、导出函数签名、Koishi 数据库字段 | 用拟升级的官方发行包核对快照、端点、输出归一化和生命周期；再更新依赖、验收和兼容性记录。 |

## 上游核对入口

本文以 HDSI **1.0.1** 为准，对应提交 `cafc0717f2754777e631a4937d2d62c5b1bd649a`。读发布包和该提交的源码可以核对导出函数和运行行为。 [正式发行版](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)

- 叙事器挂接和恢复。 [服务 API](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L1406-L1409)
- 私聊输入、请求代次和宿主提交。 [Turn executor](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrative/turn-executor.ts)
- 合约构造、输出恢复及常规模型所有权。 [Narrator](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrator.ts) · [服务端校验](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L4442-L4585) · [模型路由](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/model-routing.ts)
