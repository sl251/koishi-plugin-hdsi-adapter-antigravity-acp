import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { Schema, type Context } from 'koishi'
import { bindNarrator, routeDefaults, type NarrativeConfig } from './narrative'

export const name = 'hdsi-adapter-antigravity-acp'
export const inject = { required: ['interlude', 'database'] }

export interface Config extends NarrativeConfig {
  cliPath: string
}

export const Config: Schema<Config> = Schema.object({
  owner: Schema.object({
    platform: Schema.string().required().description('Koishi 平台，例如 onebot。'),
    selfId: Schema.string().required().description('私聊使用的机器人账号 ID。'),
    userId: Schema.string().required().description('使用本机 Antigravity 账号的唯一用户 ID。'),
  }).required().description('唯一允许使用 ACP 的私聊身份。'),
  cliPath: Schema.string().default('').description('官方 agy 可执行文件的绝对路径。留空时从 PATH 和标准用户安装目录查找。'),
  model: Schema.string().default('').description('ACP 模型选项 ID，留空使用 CLI 默认模型。'),
  timeout: Schema.natural().min(1000).max(600000).step(1000).default(120000)
    .description('每轮启动、选模和生成的总时限，单位毫秒。'),
  routes: Schema.object({
    privateText: Schema.boolean().default(routeDefaults.privateText).description('将绑定私聊文字交给 ACP。'),
    privateImages: Schema.boolean().default(routeDefaults.privateImages).description('将绑定私聊的当前原生图片交给支持图片的 ACP。'),
    advance: Schema.boolean().default(routeDefaults.advance).description('将单用户故事的纯推进交给 ACP。'),
    proactive: Schema.boolean().default(routeDefaults.proactive).description('将允许联系唯一绑定用户的推进交给 ACP。沿用 HDSI 的投递策略。'),
  }).default(routeDefaults).description('各开关关闭时使用 HDSI 常规路由。'),
})

function executable(configured: string) {
  const windows = process.platform === 'win32'
  const filename = windows ? 'agy.exe' : 'agy'
  if (configured) {
    if (!isAbsolute(configured) || (windows && !configured.toLowerCase().endsWith('.exe'))) {
      throw new Error('请填写官方 agy 可执行文件的绝对路径。')
    }
    try { accessSync(configured, constants.X_OK) }
    catch { throw new Error('配置中的 Antigravity CLI 不可执行，请检查路径和 Koishi 账户权限。') }
    return configured
  }
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute)
  if (windows && process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'agy', 'bin'))
  dirs.push(join(homedir(), '.local', 'bin'))
  for (const dir of dirs) {
    const file = join(dir, filename)
    try { accessSync(file, constants.X_OK); return file }
    catch { /* Try the next installation directory. */ }
  }
  throw new Error('找不到官方 Antigravity CLI，请安装 agy 或在配置中填写其绝对路径。')
}

export function apply(ctx: Context, config: Config) {
  const { platform, selfId, userId } = config.owner
  const owner = { platform: platform.trim(), selfId: selfId.trim(), userId: userId.trim() }
  if (!owner.platform || !owner.selfId || !owner.userId || Object.values(owner).some(id => /\p{Cc}/u.test(id))) {
    throw new Error('必须指定唯一的 ACP 私聊平台、机器人账号和用户账号。')
  }
  bindNarrator(ctx, { ...config, owner, model: config.model.trim() }, { file: executable(config.cliPath.trim()) })
}
