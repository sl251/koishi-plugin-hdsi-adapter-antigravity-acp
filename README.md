# HDS-Interlude Antigravity ACP 适配器

[English](README.en.md) · [架构](docs/architecture.md) · [兼容性](docs/compatibility.md) · [验收报告](docs/validation.md)

这个独立 Koishi 插件为 HDS-Interlude（HDSI）配置一个单用户文字私聊入口。官方 Antigravity CLI 负责当轮叙事并返回 JSON。HDSI 按原有契约读取人设、记忆和故事状态，并校验、保存和投递结果。

## 安装私有候选包

- 使用 Koishi 4.18.11、官方 HDSI 1.0.1 和 Node.js 22.15 或更新版本。原版 HDSI 1.0.1 的入口会加载 `@koishijs/console`，请使该依赖在 Koishi 项目中可解析。
- 以运行 Koishi 的同一系统账户安装官方 Antigravity CLI，运行 `agy acp --help` 检查 ACP，并用 `agy` 完成官方登录。实机验收版本是 1.5.28。[Google CLI 文档](https://antigravity.google/docs/cli/acp/)
- 从私有 Release 取下候选包，在 Koishi 项目目录安装。[候选 Release](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.1)

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.1.tgz
```

启用 HDSI，然后在 `koishi.yml` 的 `plugins` 下加入适配器。账号 ID 请用字符串。填写 CLI 绝对路径时，Windows 使用 `agy.exe`。

```yaml
hdsi-adapter-antigravity-acp:
  owner:
    platform: onebot
    selfId: "10000001"
    userId: "10000002"
  cliPath: ""
  model: ""
  timeout: 120000
```

`cliPath` 留空时从 PATH 和标准用户目录查找。模型留空使用 CLI 默认值。指定模型时填写 ACP 会话返回的选项 ID，例如实测的 `gemini-4-carbon`。HDSI 的模型特化档位需为 `off` 才启用 ACP 路由。请保留常规模型连接来承担原有后台、旁路及降级任务。

## 使用

- 从绑定的账号向指定机器人发送私聊文字。该故事须仅有一个已登记参与者，当前入站与回复端点须匹配绑定。共享故事加入其他参与者、启用群投递或使用多端点选路时，继续走 HDSI 原路由。
- 每次 ACP 叙事发送当前的完整故事快照，使用一轮新会话。ACP 回包通过 HDSI 的整稿校验后才投递。逐泡延迟仍由 HDSI 执行。
- 在绑定私聊用 `interlude.acp.cancel` 取消正在等待的 ACP 叙事。HDSI 沉浸模式会屏蔽命令。HDSI 仍按自己的 `narrativeRetryMaxAttempts` 安排失败重试，要求取消后也不补写时可将该值设为 `0`。
- 停用或卸载适配器会恢复安装前的 HDSI 叙事器。已持久化的故事、记忆、计划和投递账本继续由 HDSI 管理。

此候选版供 Antigravity 账号所有者通过绑定的个人私聊使用。认证、会话和计费都由官方 CLI 管理。角色专用 agent 及其额度按官方运行时规则处理。[Google 服务条款 §6](https://antigravity.google/terms/)

## 验证

```sh
npm ci
npm test
npm pack
npm run test:live -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.1.tgz /absolute/path/to/agy gemini-4-carbon
```

CI 用官方 HDSI 发行包、真实 OneBot 适配器和模拟 ACP 子进程，账号验收脚本另行调用已登录的官方 AGY。两条路径均使用本地 OneBot 测试对端。[验收范围与结果](docs/validation.md)
