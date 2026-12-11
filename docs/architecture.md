# 架构

## HDSI 扩展边界

核对的 GitHub `master` 与正式 tag `1.0.1` 指向提交 `cafc0717f2754777e631a4937d2d62c5b1bd649a`。npm 与 Release 附件的 tarball SHA-256 相同。实际安装包导出 `systemPrompt()`、`toPromptPayload()`、`repairBareQuotes()` 和 `normalizeScriptField()`，运行时提供 `ctx.interlude.getNarrator()` / `setNarrator()`。[版本来源](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1) · [服务接线](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L1406-L1409)

```mermaid
flowchart LR
  A[OneBot 私聊事件] --> B[HDSI 入站、故事与记忆]
  B --> C[HDSI NarrativeRequest]
  C --> D{任务和单用户端点}
  D -->|命中| E[原版提示词与完整快照]
  E --> F[官方 agy acp 专用叙事 agent]
  F --> G[完整 NarrativeDecision]
  D -->|其余| H[HDSI 原叙事器与原模型路由]
  H --> G
  G --> I[HDSI 校验、持久化、账本与投递]
```

1. Koishi 服务注入跟踪 `interlude`，取得原叙事器后按实例登记代理。释放时校验所有权再恢复原对象，并取消在途 ACP 回合。宿主被卸载后重新启用时，Koishi 以新实例重新注入。
2. 代理按宿主相位识别私聊文字、当前私聊图片、纯推进和允许主动联系的推进。路由要求唯一活跃参与者、唯一用户端点，并核对宿主实际寻址。Alter 和模型自检沿用原对象的绑定方法。模型配置表继续管理常规模型路由、限额和故障转移。[路由来源](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/model-routing.ts#L39-L66)
3. 每轮按当前 `NarrativeRequest` 调用原版编译器生成系统合约和故事 JSON。系统合约带入故事文风、写作选项和功能开关。候选版为成稿模式，调用方收到完整 JSON 后才进行 HDSI 原生归一化。原版宽容 JSON 解析器为私有函数，适配器接收单个 JSON 对象或完整的 JSON 代码围栏，并复用宿主裸引号修补和剧本字段校验。[原版编译与解析](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrator.ts#L1068-L1180) · [接收决策与落库](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L4151-L4327) · [私聊回合](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/narrative/turn-executor.ts#L175-L280)
4. 适配器在发送前和接收后复查叙事器归属、端点、故事设置与 overlay、游标、叙事版本和已注入事实。HDSI 继续负责结构修复、跨时间边界检查、落库和投递。新消息打断时，宿主按请求代次丢弃旧稿。适配器在正式提交边界之前返回，无法对宿主之后的事务作原子保证。[校验与错误处理](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/blob/cafc0717f2754777e631a4937d2d62c5b1bd649a/src/service.ts#L4442-L4585)

## 会话与权限

HDSI 的输入是某一时点的完整编辑投影。记忆会压缩，管理员可修改设定和 overlay，自动推进可改变游标和近期条目。只重播聊天增量会让 CLI 保留宿主已撤销的上下文。候选版对每个合格快照建立单个官方 ACP 会话，验证明确选定的模型 ID，接收当轮正文，然后关闭会话和进程。

进程工作目录、AGY 设置和角色 agent 都位于每轮临时目录。角色通过官方自定义 agent 配置提供指令，工具和技能列表为空，禁用默认自定义项，并在权限配置里拒绝文件、命令、URL 和 MCP 操作。ACP 握手不提供客户端文件访问和终端，权限请求被拒绝，出现工具活动则取消整轮。这个权限层使用官方 CLI 的工具配置，并让子进程在 Koishi 运行账户下执行。认证由 CLI 使用同一账户的官方登录态。[自定义 agent](https://antigravity.google/blog/introducing-custom-agents/) · [CLI 权限](https://antigravity.google/docs/agent-permissions/)

超时覆盖进程启动、初始化、会话创建、选模和推理。取消后发送 `session/cancel`，再关闭会话并回收进程和临时目录，每一步都有有限等待。Unix 使用 POSIX 进程组，Windows 使用当前存活的子进程树。同一 Koishi 应用在重载时继续等待当前进程回收。HDSI 1.0.1 没有向叙事器提供打断回调，新入站可让宿主丢弃旧稿，已提交给 CLI 的请求仍可能产生计费。Koishi 和 CLI 父进程被强杀后的 Windows 子进程回收尚无实测保证。

图片输入由宿主下载和解析。适配器按 ACP 握手能力协商后发送类型明确的内联图片块，出站 ACP prompt 上限为 4 MiB，入站单帧上限为 1 MiB。握手未声明图片支持、格式或大小不合条件时，先回收 CLI，再确认原故事与端点仍可用，最后调用原叙事器。

调试日志记录准备、推理、退出耗时，输入字节和官方 ACP 报告的上下文用量。指标只描述观察到的本轮 ACP 调用。CLI 内部重试和账号额度由 Antigravity 管理。模型发现走同一权限设置和进程回收路径，以独立空白会话读取模型 ID。

## 复用来源

进程环境筛选、Windows/POSIX 回收和 CLI 通知识别沿用用户的 ChatLuna 实现。ACP 客户端沿用其 SDK、stdio 消息边界、分组目录解析和选模回读，并按一轮一会话收窄到文字。AstrBot 的历史漂移、防重放和权限回归提供了设计参考。此处选择角色专用 agent 以收紧文字回合工具集，额度仍由官方运行时计量。 [AstrBot 架构](https://github.com/sl251/astrbot_plugin_antigravity_acp/blob/070be10059e3b85ea0972377dee9747e9fc512ea/docs/architecture.md)
