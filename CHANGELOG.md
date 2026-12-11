# Changelog / 变更日志

## 0.1.0-rc.2

- Added opt-in current private images, single-owner background advances, and proactive contact authored during an advance. 新增当前私聊图片、单用户后台推进和推进时主动联系的独立开关。
- Added Koishi model discovery, routing status, per-turn startup and inference measurements, and ACP context token observations when reported. 增加 Koishi 选模查询、路由状态及本轮启动、推理和 ACP 上下文观测。
- Rechecked the owner route and story snapshot around inference, including settings, cursor, and overlay edits. Serialized ACP process ownership across plugin reloads and tightened incoming protocol limits. 在推理前后复核端点与故事快照，覆盖设定、游标、overlay 修改，并补强插件重载回收和协议输入上限。
- Installed the same packed candidate on Windows and Linux CI, with official HDSI bundle integrity checks. Windows 和 Linux CI 安装同一候选包并核验 HDSI 官方发行包。

## 0.1.0-rc.1

- First private candidate for single-owner text narration through the official Antigravity CLI. 首个私有候选版，支持通过官方 Antigravity CLI 完成单用户文字叙事。
