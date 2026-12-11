# 验收与复现 / Validation

发布附件在公开准备时仅重新打包了说明文档，编译产物和包元数据逐字节保持一致。本页所列验收数据对应原始验收包，当前下载包的 SHA-256 见同一 Release 的校验文件。

[架构](architecture.md) · [兼容性](compatibility.md)

## v0.1.0-rc.2 证据

原始验收包的 SHA-256 为 `185c4b80511d41396753689ac7fb459e0b163dedf6078b3f05ef8de5286f3d30`。Windows 和 Linux CI 各通过 16 项测试，两端安装的是同一个包。Windows 官方 CLI 也使用这份包。 [CI](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/actions) · [逐轮记录](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/download/v0.1.0-rc.2/windows-live-evidence.json)

测试通过真实 Koishi、官方 HDSI 和 OneBot 适配器运行。OneBot 对端位于本机，故事和图片均为合成测试数据。CI 使用 ACP 与常规模型夹具。Windows 实测另行调用已登录的官方 AGY CLI 1.5.28 和 `gemini-4-carbon`，运行环境为 Node.js 24.11.1、Koishi 4.18.11、OneBot 6.9.5 和 ACP SDK 2.14.0。 [官方 CLI 版本](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)

HDSI 1.0.1 对应提交 `cafc0717f2754777e631a4937d2d62c5b1bd649a`。GitHub 发布资产和 npm tarball 的 SHA-256 都为 `818614ac1330f866c25de7b16be7dd7d79fbca4196ae8db19ef15ffe43815087`。安装夹具核对宿主和适配器在锁文件中的包完整性，以及运行前后的 HDSI 入口摘要。 [HDSI 官方发行包](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)

| 路径 | 官方 HDSI 与 ACP 夹具 | 官方 Windows CLI |
| --- | --- | --- |
| 私聊与快照 | 结构修复使用独立会话并只投递成稿。覆盖无常规模型时的静默回退、更新故事、旧回合打断及别名隔离。 | 两次文字落库并收到 OneBot 回执，第二轮使用更新后的 overlay 和前轮回复。另一次独立试跑在文字回合遇到 80 秒超时。 |
| 当前私聊图片 | 核对图片块，后续快照无重复图片字节，CLI 缺能力时常规路径仍收到图片。 | 识别随机排列的色块，形成正确回复及平台回执。 |
| 自动推进 | 到期条件下的 `advance` 更新故事且未外发。 | 通过宿主手动入口完成真实推理和状态更新。 |
| 推进中主动联系 | 匹配绑定目标的即时动作获得一次回执。拒绝不合规的旧式输出。独立到期计划仍使用常规模型。 | 最终包的单项试验在 150 秒到期前未获得 CLI 结果，没有确认送达。 |
| 模型发现、取消和进程 | 覆盖握手、选模、异常退出、取消、重载和原叙事器恢复。 | 模型发现未提交 prompt。验证超时、用户取消后的工作区回收，以及停用和卸载后的原路由。 |
| 压缩和其他侧任务 | 压缩、模型自检、路由和故障转移沿用 HDSI。 | 本轮实机范围为叙事主路径。 |

四个成功叙事回合对应四次 ACP `session/prompt`，当时的常规模型请求数为零。该计数度量适配器派发，CLI 内部重试次数需要独立证据。Linux 官方 CLI 推理、多小时常驻、生产 QQ/NapCat、现代主动计划的完整周期和 Windows 强杀后的回收仍待验证。

## 最终包性能样本

| 实测任务 | 样本数 | 启动至发出 prompt | 发出 prompt 至回包 | ACP 上下文 token |
| --- | ---: | ---: | ---: | ---: |
| 私聊文字 | 2 | 2.58–2.70 秒 | 25.54–33.33 秒 | 9,698–10,813 |
| 当前私聊图片 | 1 | 3.20 秒 | 18.63 秒 | 11,387 |
| 手动触发推进 | 1 | 2.86 秒 | 30.85 秒 | 9,590 |

启动包含临时工作区、握手、会话创建和选模。表内 token 来自 `usage_update.used`，反映会话当前上下文。样本缺少可按轮归因的账单或权益扣减。早期包额外完成五轮连续文字叙事，独立记录于验收附件。 [最终与早期记录](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/download/v0.1.0-rc.2/windows-live-evidence.json)

## 本地复现

```sh
npm ci
npm run typecheck
npm test
npm pack
npm run test:packaged -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
```

以下命令使用已登录的官方 CLI 发送真实 prompt。纯推进模式可设为 `advance`，主动联系模式可设为 `proactive`。末尾的数字表示额外连续文字回合数，默认为 0。选择模型时使用 CLI 实际公布的 ID。

```sh
HDSI_LIVE_BACKGROUND=advance npm run test:live -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz /absolute/path/to/agy gemini-4-carbon 0
```

PowerShell 中先设置 `$env:HDSI_LIVE_BACKGROUND = 'advance'`，再执行 `npm run test:live`，使用官方 `agy.exe` 的绝对路径。

The CI runs verify the same candidate archive against the official HDSI release on Linux and Windows. Separate Windows CLI runs confirmed text, updated story state, current images, manual advance, cancellation, and removal. Proactive contact passed fixture delivery, while the focused official CLI attempt timed out. The JSON asset separates those results from the earlier five-turn continuous sample. [Release evidence](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.2)
