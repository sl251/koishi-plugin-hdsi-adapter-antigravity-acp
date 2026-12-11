# HDS-Interlude Antigravity ACP 适配器

[English](README.en.md) · [维护入口](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/blob/main/AGENTS.md) · [架构](docs/architecture.md) · [兼容性](docs/compatibility.md) · [验收](docs/validation.md) · [变更日志](CHANGELOG.md)

这个 Koishi 插件让 HDS-Interlude（HDSI）通过官方 Antigravity CLI 为一个绑定账号生成私聊叙事。每轮将 HDSI 提供的当前故事快照交给专用 ACP agent。HDSI 继续校验决策、更新故事和记账投递。

## 安装

1. 准备 Node.js 22.15 或更新版本、Koishi、数据库服务、`@koishijs/console` 和官方 HDSI **1.0.1**。验收使用 Koishi 4.18.11。 [HDSI 发行包](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)
2. 使用运行 Koishi 的同一系统账户安装并登录官方 Antigravity CLI。用 `agy acp --help` 检查 ACP 入口。实机验收使用 CLI 1.5.28。 [官方 CLI 文档](https://antigravity.google/docs/cli/acp/)
3. 从 Releases 下载候选版 `.tgz`，在 Koishi 项目中安装。 [v0.1.0-rc.2](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.2)

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
```

先启用 HDSI，将 HDSI 的模型特化设为 `off`。然后在 Koishi 插件设置中启用适配器，也可以将下列配置放在 `koishi.yml` 的 `plugins` 下。示例中的账号 ID 是字符串，需替换成绑定的机器人和用户。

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

`cliPath` 留空时搜索 PATH 和标准安装目录。显式配置应指向官方可执行文件的绝对路径，Windows 使用 `agy.exe`。 `model` 留空使用 CLI 默认模型，显式配置使用 ACP 会话公布的模型 ID。 `timeout` 以毫秒计，覆盖启动、选模和推理。

## 路由与命令

| 开关 | 默认值 | 适用场景 |
| --- | --- | --- |
| `privateText` | 开 | 唯一参与者的绑定私聊文字 |
| `privateImages` | 关 | 当前私聊图片。HDSI Vision 需启用 `native`，CLI 需声明图片能力 |
| `advance` | 关 | HDSI 关闭主动出站时的单用户故事推进 |
| `proactive` | 关 | HDSI 允许主动出站时的单用户故事推进，可即时联系绑定账号。候选版通过了夹具投递验证，官方 CLI 单项实测超时 |

其他会话、独立到期计划、历史群图和模型侧任务沿用 HDSI 的常规模型配置。启用适配器后仍可使用 HDSI 的模型中心管理这些路由。 [完整路由条件与宿主限制](docs/compatibility.md)

在绑定私聊中使用以下命令。HDSI 沉浸模式可能拦截命令。

| 命令 | 行为 |
| --- | --- |
| `interlude.acp.models` | 查看可填入 `model` 的 ID 和 CLI 图片能力。发现过程只创建会话并读取选项 |
| `interlude.acp.status` | 查看路由开关、运行状态和最近一次结果 |
| `interlude.acp.cancel` | 取消正在运行的 ACP 任务。HDSI 仍按 `narrativeRetryMaxAttempts` 决定是否安排常规重试 |

适配器面向 Antigravity 账号所有者的个人私聊。登录态、会话和计费由官方 CLI 管理。 [Google Antigravity 条款 §6](https://antigravity.google/terms/)

## 开发与验收

```sh
npm ci
npm run typecheck
npm test
```

CI 在 Windows 和 Linux 安装同一个打包候选版，使用官方 HDSI 和 ACP 夹具。Windows 上的官方 CLI 实测、出站回执、性能样本与待验证范围另见验收文档。 [架构](docs/architecture.md) · [验收与复现命令](docs/validation.md)

当前项目元数据为 `UNLICENSED`。发行物通过仓库 Releases 提供。
