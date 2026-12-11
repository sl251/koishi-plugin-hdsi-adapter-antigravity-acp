# 验收报告

发布附件在公开准备时仅重新打包了说明文档，编译产物和包元数据逐字节保持一致。本页所列验收数据对应原始验收包，当前下载包的 SHA-256 见同一 Release 的校验文件。

验收日期为 2026-12-11。候选版本为 `0.1.0-rc.1`。

## 原版发行包与运行环境

- HDSI 1.0.1 的 GitHub 发布 tag 与 `master` 均对应 `cafc0717f2754777e631a4937d2d62c5b1bd649a`。GitHub 资产与 npm 包的 SHA-256 都是 `818614ac1330f866c25de7b16be7dd7d79fbca4196ae8db19ef15ffe43815087`。独立测试还校验已安装 HDSI 入口文件的 SHA-256，运行结束后再次校验相同文件。[官方 Release](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)
- Windows、Node.js 24.11.1、Koishi 4.18.11、HDSI 1.0.1、OneBot 6.9.5、内存数据库 3.7.0、ACP SDK 2.14.0。官方 AGY CLI 1.5.28 的 Authenticode 签名为 Google LLC，二进制 SHA-256 为 `6d37dca0411c925695687eadc38aa414693fa4ac6f8d91db82b768c2dd600b02`。[官方 CLI 版本](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)
- 在单独生成的 Koishi 项目里安装 `npm pack` 的适配器，并核对其 npm lock SHA-512。私聊事件和平台投递走真实 Koishi OneBot 插件及本地 WebSocket 测试对端，推理走官方已登录 AGY 和真实上游模型。常规模型路径用本地确定性供应商夹具。验收使用虚构故事和随机测试数据。

## 真实 AGY 结果

| 验收项 | 观察结果 |
| --- | --- |
| 安装、启用与选模 | 原版 HDSI 实例实际调用打包适配器。官方 AGY 回读选模，`gemini-4-carbon` 完成两个独立 ACP 会话。 |
| 文字私聊、结构化输出 | 两轮均有符合验收值的可见回复。HDSI 记录两次叙事更新，剧本行包含实际发送内容，私聊消息持久化且收到 OneBot 成功回执。常规主模型调用数为 0。 |
| 快照更新 | 先发送随机标记，随后通过 HDSI 更新故事。第二轮只询问当前地点和上一轮标记，最终回复准确组合新地点与前一轮内容。 |
| 重载、超时、取消与回收 | 重载适配器配置后，把总时限设为 1 秒触发超时。再用绑定用户的 `interlude.acp.cancel` 取消另一次真实 CLI 回合。两次均清理临时目录，业务回复与常规主模型调用均为 0。 |
| 停用与卸载 | 停用后核对原叙事器对象恢复，并用常规供应商夹具完成一次带确认的私聊投递。卸载实装 npm 依赖后包目录消失，HDSI 入口校验仍一致。 |

[真实验收脚本](../tests/live.cjs)

## 模拟 ACP 回归与 CI

本地 `npm test` 9 项通过，0 失败，0 跳过。CI 在 Windows 与 Ubuntu 运行相同用例、类型检查及打包检查。用例运行官方 HDSI 发行包、实际 OneBot 适配器和 ACP SDK，ACP agent 及常规供应商由测试夹具提供，CI 不消耗真实 AGY 帐号额度。

- SDK 握手、分组选模、未公布或未确认的模型、非当前会话分片、思考分片、权限拒绝、超时、取消、进程异常退出及下一轮恢复。独立子进程记录 `session/cancel` 与 `session/close`，并核对已退出 PID 和已移除的运行目录。
- HDSI 的结构修复确实请求第二份草稿，使用不同 ACP 会话并只产生一次投递。最新 overlay、长期事实和已确认的前一轮消息进入下一份宿主快照。错误 JSON 触发原生持久化重试，并在新的成功用户回合取消待执行重试。
- 自动叙事路由通过手动触发的 HDSI 推进走常规模型。实际压缩调用进入原 compactor 并写入检查点。模型自检使用常规侧任务和 Embedding 连接。另一参与者触发常规模型的 503 故障转移。单用户限制在故事加入其他参与者后仍生效。
- 运行中取消、适配器强制配置重载、HDSI 服务卸载后重新装载、删除适配器以及无常规模型时恢复静默叙事器均通过。

[模拟用例](../tests/) · [GitHub Actions](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/actions)

## 实测边界

私聊经过实际 OneBot 协议和宿主中间件，平台对端为本地夹具。正式 QQ/NapCat 外部实例、Linux 官方 AGY 登录、实际 Alter 与识图供应商、长期主动联系投递，以及系统强杀后的 Windows 孤儿进程未纳入实机验收。HDSI 的可选模型统计与日志仍按其原始常规模型路由显示。
