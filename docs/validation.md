# 验收与测量 / Validation

发布附件在公开准备时仅重新打包了说明文档，编译产物和包元数据逐字节保持一致。本页所列验收数据对应原始验收包，当前下载包的 SHA-256 见同一 Release 的校验文件。

## 发行物与测试环境

- HDSI 1.0.1 对应提交 `cafc0717f2754777e631a4937d2d62c5b1bd649a`。GitHub 发布资产和 npm 包的 SHA-256 都是 `818614ac1330f866c25de7b16be7dd7d79fbca4196ae8db19ef15ffe43815087`。测试核对锁文件中官方包和适配器的 SHA-512，以及宿主入口在运行前后的 SHA-256。 [官方 HDSI 发行包](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)
- Windows 实机使用 Node.js 24.11.1、Koishi 4.18.11、OneBot 6.9.5、ACP SDK 2.14.0、Google LLC 签名的 AGY CLI 1.5.28 和 `gemini-4-carbon`。实验由真实 OneBot 适配器对接本地测试收发端，故事和图片为合成测试数据。 [官方 CLI](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)
- CI 先在 Linux 打包，把同一个 tarball 交给 Windows 和 Linux 的独立 npm 项目安装。CI 使用真实宿主和 OneBot 适配器、ACP 子进程夹具及确定性的常规模型夹具。 [CI](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/actions)

## 各路径的证据

| 路径 | 夹具验证 | 官方 CLI 实测 |
| --- | --- | --- |
| 私聊文字 | 结构修复分会话执行，确认只投递成稿；同轮异源分片不进入当前结果。 | 真实模型复述随机标记、读取修改后的 overlay 和前轮已持久化回复。 |
| 并发、状态与路由 | 新消息打断、管理员改设定、暂停及重载、端点别名、宿主原生降级和失败重试。 | 文本回合逐次落库并收到 OneBot 回执。测试独立记录 ACP prompt 数与常规模型请求数。 |
| 当前私聊图片 | 真实宿主处理 OneBot 图片。检查 ACP 图片块、后续快照不重复提交字节、未声明图片能力时原路由仍拿到图片。 | 随机排列的色块得到准确的颜色顺序和平台回执。 |
| 自动推进 | 宿主到期条件触发 ACP；剧本状态推进且没有主动外发。 | 使用公开的手动推进入口，真推理完成并落库。 |
| 主动联系 | 使用宿主兼容的跨会话动作从推进发出单用户私聊，核对投递账本。独立的到期计划仍用常规模型。 | 早期试验把旧式到期主动联系路由给 ACP，实测超时后宿主再次扫描同一计划。此路径回归原宿主。推进中主动联系的官方 CLI 覆盖以发布记录为准。 |
| 模型发现、取消、进程回收 | 验证握手、选模回读、工具权限拒绝、异常退出后下一轮恢复、插件停用和 HDSI 重载。 | 真实握手列出模型 ID 和图片能力。取消、超时、卸载的结果以私有 Release 的验收记录为准。 |
| 侧任务与群历史图片 | 压缩、模型自检和备用路由仍由 HDSI 处理。 | 保留原宿主能力；本次真推理覆盖私聊当前图片。 |

## 性能与额度

候选取样使用相同的官方 Windows CLI 和每轮新会话。以下是修改后的早期包实测，正式候选包的 SHA-256 和逐轮数据见私有 Release 附件。

| 实测任务 | 样本量 | 启动至发出 prompt | 发出 prompt 至回包 | ACP 报告的上下文 token |
| --- | ---: | ---: | ---: | ---: |
| 私聊文字 | 7 | 1.98–2.96 秒 | 15.51–26.03 秒 | 9,950–11,755 |
| 当前私聊图片 | 1 | 2.42 秒 | 24.73 秒 | 12,056 |
| 手动触发推进 | 1 | 2.88 秒 | 43.93 秒 | 11,990 |

启动计入临时工作区、初始化、会话创建与选模。窗口为 1,048,576 token。表内 token 是运行时的 `usage_update.used`，它度量会话当前上下文。样本未取得可按轮归因的账单或权益扣减，无法从上下文用量推算订阅额度。CLI 内部的重试次数也无法由 `session/prompt` 计数推断。

这些样本包含 5 个额外的连续文字回合。它们能检查短时间趋势、回执和工作区回收。多小时或多日常驻、Linux 官方 CLI 登录推理、生产 QQ／NapCat、现代主动计划的完整周期及强杀父进程的 Windows 回收仍待验证。

## 复现 / Reproduce

```sh
npm ci
npm pack
npm run test:packaged -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
HDSI_LIVE_BACKGROUND=advance npm run test:live -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz /absolute/path/to/agy gemini-4-carbon 5
```

PowerShell 先设置 `$env:HDSI_LIVE_BACKGROUND = 'advance'`，再运行同一条 `npm run test:live` 命令。末尾的 `5` 指额外的真实连续文字回合，可用 `0` 跳过。将模式设为 `proactive` 可测试由推进触发的主动联系。

The two CI runners install the same archive with the official host. Live evidence records the archive hash, official CLI version, confirmed receipts, and per-turn measurements from the local OneBot test setup. Timing samples do not measure billed quota. The advance was triggered through the host's manual API. A preliminary ACP experiment for a legacy due check timed out and the host scanned it again, so due plans use the host's conventional path. [Release evidence](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.2)
