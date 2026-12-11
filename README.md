# HDS-Interlude Antigravity ACP 适配器

[English](README.en.md) · [架构](docs/architecture.md) · [兼容性](docs/compatibility.md) · [验收报告](docs/validation.md) · [变更日志](CHANGELOG.md)

让单人私聊的 [HDS-Interlude（HDSI）](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1) 通过官方 **Antigravity CLI（ACP）** 生成主叙事的 Koishi 插件。

插件仅负责在符合条件的私聊回合中将当前故事快照交给 ACP 生成叙事；决策校验、故事状态更新与消息投递仍由 HDSI 完成。

## 前置条件

- **Node.js** 22.15 或更高版本
- **Koishi**、数据库服务、`@koishijs/console` 与官方 **HDSI 1.0.1**
- 与运行 Koishi 的**同一系统账户**下已安装并登录的官方 [Antigravity CLI](https://antigravity.google/docs/cli/acp/)（可用 `agy acp --help` 确认 ACP 入口可用）

## 安装与配置

### 1. 安装插件

从 [Releases](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases) 下载对应版本的 `.tgz` 发行包，在 Koishi 项目目录中安装：

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-<version>.tgz
```

### 2. 配置 HDSI 与插件

先启用 HDSI，并将其**模型特化**设为 `off`。随后在 Koishi 控制台启用本插件，或在 `koishi.yml` 的 `plugins` 下加入以下配置（账号 ID 需替换为实际值并保持字符串类型）：

```yaml
hdsi-adapter-antigravity-acp:
  owner:
    platform: onebot
    selfId: "10000001"
    userId: "10000002"
  cliPath: ""
  model: ""
  timeout: 120000
  routes:
    privateText: true
    privateImages: false
    advance: false
    proactive: false
```

| 配置项 | 说明 |
| --- | --- |
| `owner` | 绑定的唯一私聊目标（平台、机器人账号 `selfId`、用户账号 `userId`） |
| `cliPath` | 留空时自动搜索 `PATH` 与标准安装目录；手动填写须为官方可执行文件的绝对路径（Windows 下为 `agy.exe`） |
| `model` | 留空时使用 CLI 默认模型；手动填写须使用 `interlude.acp.models` 列出的模型 ID |
| `timeout` | 单次任务超时时间（毫秒），覆盖启动、选模与推理全过程 |

## 接管范围与路由开关

**本插件仅接管 HDSI 主叙事（`main`）中符合条件的单人绑定私聊回合。**

其余任务继续沿用 HDSI 原本的常规模型配置，包括：压缩（`compaction`）、时间导演（`timeline`）、Alter 侧端分析（`alter`）、向量嵌入（`embedding`）、表情包描述（`stickers`）、侧端识图（`vision`）、考据（`research`），以及群聊、独立到期计划、对话后续、宿主重试和历史群图。完整条件与宿主限制见 [兼容性文档](docs/compatibility.md)。

| 开关 | 默认值 | 适用场景 |
| --- | --- | --- |
| `privateText` | 开 | 唯一参与者的绑定私聊文字 |
| `privateImages` | 关 | 当前私聊原生图片（需 HDSI Vision 启用 `native` 且 CLI 声明图片能力） |
| `advance` | 关 | HDSI 关闭主动出站时的单用户故事推进 |
| `proactive` | 关 | HDSI 允许主动出站时的单用户故事推进，可即时联系绑定账号（实验性，实测状态见 [验收报告](docs/validation.md)） |

## 命令

在绑定私聊中使用以下命令（注意：HDSI 沉浸模式可能会拦截命令）：

| 命令 | 说明 |
| --- | --- |
| `interlude.acp.models` | 查看当前 CLI 账号可用的模型 ID 与图片能力（仅读取会话选项，不提交提示词） |
| `interlude.acp.status` | 查看路由开关、当前运行状态与最近一次执行结果 |
| `interlude.acp.cancel` | 取消正在运行的 ACP 任务（HDSI 仍按 `narrativeRetryMaxAttempts` 决定是否安排常规重试） |

## 开发与维护

```sh
npm ci
npm run typecheck
npm test
```

CI 在 Windows 与 Linux 上使用官方 HDSI 和 ACP 夹具测试同一打包发行物。更多开发约定、架构与实机实测细节见 [维护入口](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/blob/main/AGENTS.md)、[架构文档](docs/architecture.md) 与 [验收报告](docs/validation.md)。

## 许可证与条款

- 本插件采用 GNU Affero 通用公共许可证第 3 版（[`AGPL-3.0-only`](LICENSE)）。
- 仅面向 Antigravity 账号所有者的个人私聊使用；登录态、会话与计费由官方 CLI 管理，受 [Google Antigravity 条款 §6](https://antigravity.google/terms/) 约束。
- HDSI、ACP SDK 与官方 Antigravity CLI 分别适用各自的许可证或服务条款。
