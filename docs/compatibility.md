# HDSI 1.0.1 兼容性 / Compatibility

[架构](architecture.md) · [验证与复现](validation.md)

固定宿主为官方 HDSI 1.0.1，验收环境使用 Koishi 4.18.11、Node.js 24.11.1 和官方 AGY CLI 1.5.28。适配器依赖该版 HDSI 的叙事器挂接、提示构造函数和 Koishi 数据库表。升级 HDSI 前需重新核对这些契约。 [官方发行包](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)

| 任务 / Task | 归属 / Routing |
| --- | --- |
| 私聊文字 / Private text | `routes.privateText` 默认开启。故事仅有绑定的活跃参与者，且本轮来源、已登记账号和实际出站端点一致。 |
| 当前私聊图片 / Current private images | `routes.privateImages` 默认关闭。启用 HDSI Vision 的 `native` 模式后，适配器从宿主收到 PNG、JPEG、WebP 或 GIF 的字节并构造 ACP 图片块。CLI 未声明图片能力、编码不受支持或图片超限时，可在提交 ACP prompt 前沿用原路由。推理已提交后的错误由宿主处理。 |
| 自动推进 / Advance | `routes.advance` 默认关闭。宿主关闭主动出站时，接管单用户、无群背景、无到期计划的 `advance`。 |
| 主动联系 / Proactive contact | `routes.proactive` 默认关闭。宿主允许主动出站且启用跨会话动作时，可接管只允许联系绑定参与者的 `advance`。即时私聊使用 HDSI 1.0.1 的 `crossConversationActions` 兼容字段及剧本中的发言引用，由宿主验证、记账和投递。`contact-plan`、`proactive-check`、延迟消息及其他到期计划继续走宿主常规路由。 |
| 其他私聊、群聊、跨端点、音频及历史图片 / Other users, groups, audio, and historical images | 保留常规模型。HDSI 只在群回合提供 `historicalGroupImages`，当前私聊图片字节是瞬时附件；后续文字回合读取宿主保存的文本和状态。 |
| 对话后续、叙事重试及 Urge / Follow-ups, retries and Urge | 保留 HDSI 常规路由。ACP 结构修复请求仍属同类叙事，但使用新的快照和会话。已提交的 ACP 推理发生错误后，适配器把异常交给宿主，不立即重跑常规模型。 |
| 后台压缩、日程审查、时间导演、Alter、Embedding、考据、世界播种及贴纸 / Side tasks | 继续使用 HDSI 自己的服务商和故障转移，包括模型自检。侧路可在 ACP 回合前后按宿主配置独立发起。 |

多参与者故事、已登记的别名端点、跨通道选择、群背景或群来源事实，以及即时网页观察等情形保留原路由。HDSI 仍按原模型中心显示其供应商、运行条件和回退状态。ACP 的运行结果、原生图片能力和模型 ID 可从绑定私聊命令及日志查看。调试日志包含时长、输入字节和运行时报告的上下文 token 数。

## 暂缓接入 / Deferred integrations

- **压缩。** HDSI 提供 `setCompactor()`，没有公开对应 getter。替换会占用同时服务场景、overlay、日程和时间导演的对象，插件无法通过正式接口恢复当前实例及其原路由。 [宿主服务接线](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L1406-L1409)
- **Alter。** `analyzeAlter()` 的请求包含角色与近期剧本，但缺少故事、参与者和端点标识。当前适配器保留原对象的绑定方法。 [宿主 Alter 调用](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L5367-L5377)
- **私聊图片历史。** 官方宿主只为当前私聊入站提供原生图片。恢复历史图片需要依赖群聊专用附件契约或自行持久化。当前版走现有宿主兼容路径。 [宿主私聊与群聊附件入口](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrative/turn-executor.ts)
- **主动联系计划。** 实测中，旧式到期检查失败后仍由宿主按待办扫描，拦住再次推理会阻挡同故事的后续待办。新版 `communicationActions` 也依赖原始发言标签，宿主 1.0.1 的公开 provider 返回路径在解析前已经处理标签。适配器使用宿主仍接受的即时联系兼容合约。 [到期处理与输出归一化](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L3889-L3957) · [正式版动作归一化](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrative-normalizers.ts#L470-L504)
- **复用模型会话。** ACP 的会话恢复会继续使用先前历史。现有官方接口未提供以 HDSI 压缩、撤销后的快照原子替换会话上下文的保证。每轮保留独立进程和新会话。 [ACP Session Setup](https://agentclientprotocol.com/protocol/v1/session-setup)

The official HDSI release owns scheduling, retry policy, story writes, and the delivery ledger. The adapter routes eligible single-owner turns through a dedicated official agent. It requires the host's native Vision mode for current images. Existing group image history, conversation follow-ups, modern contact plans, and side tasks remain on the HDSI path. Compaction lacks a public getter to restore the original service. Alter requests lack enough identity to establish ownership. The fresh-session design keeps reverted state out of the next ACP prompt. [Architecture](architecture.md) · [Validation](validation.md)
