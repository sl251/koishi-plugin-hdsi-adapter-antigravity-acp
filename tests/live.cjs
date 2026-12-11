const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { createHash, randomBytes } = require('node:crypto')
const { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const { tmpdir } = require('node:os')
const { isAbsolute, join, resolve } = require('node:path')
const { owner, baseText, startHost, waitFor } = require('./harness.cjs')

const pkg = 'koishi-plugin-hdsi-adapter-antigravity-acp'
const hostPkg = 'koishi-plugin-hds-interlude'
const hostSRI = 'sha512-SeVqdLup8/QVDZ84a6iYvzK6rDU0K/tW1KbN5W6Oa6tYXMI9nEii0UD+DRYVvYPC2JyzDvJ4Zjzzi+tqEqZfIQ=='
const hostBundleSHA = 'f4d6fb2a6e68643a1ad0ae74b8b2dc58965256685b93eb5fed1201c23813b380'
const [archiveArg, cliPath, model = ''] = process.argv.slice(2)
const npm = process.env.npm_execpath
const sha = (file, algorithm, encoding) => createHash(algorithm).update(readFileSync(file)).digest(encoding)
const token = () => randomBytes(6).toString('hex').replace(/\d/g, digit => 'abcdefghij'[Number(digit)])
const report = (check, details = {}) => console.log(JSON.stringify({ check, ...details }))

async function main() {
  assert.ok(archiveArg && cliPath && isAbsolute(cliPath) && npm,
    'Usage: npm run test:live -- <adapter.tgz> <absolute official agy executable> [model ID]')
  const archive = resolve(archiveArg)
  const cliVersion = execFileSync(cliPath, ['--version'], { encoding: 'utf8', timeout: 15_000 }).trim()
  assert.match(cliVersion, /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/)
  const project = mkdtempSync(join(tmpdir(), 'hds-interlude-live-'))
  const runtime = join(project, 'runtime')
  const previous = process.cwd()
  const oldTemp = Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map(key => [key, process.env[key]]))
  let h
  let removeLogTarget
  try {
    mkdirSync(runtime)
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'hdsi-live-test-host', private: true }))
    const load = createRequire(join(project, 'package.json'))
    const npmRun = args => execFileSync(process.execPath, [npm, ...args], {
      cwd: project, stdio: ['ignore', 'ignore', 'inherit'], timeout: 120_000,
    })
    npmRun(['install', '--save-exact', '--no-audit', '--no-fund', archive, 'koishi@4.18.11',
      '@koishijs/plugin-http@0.6.3', '@koishijs/console@5.30.11', '@koishijs/plugin-database-memory@3.7.0',
      'koishi-plugin-adapter-onebot@6.9.5', hostPkg + '@1.0.1'])
    const lock = JSON.parse(readFileSync(join(project, 'package-lock.json'), 'utf8'))
    assert.equal(lock.packages['node_modules/' + hostPkg].integrity, hostSRI)
    assert.equal(lock.packages['node_modules/' + pkg].integrity, 'sha512-' + sha(archive, 'sha512', 'base64'))
    assert.equal(sha(load.resolve(hostPkg), 'sha256', 'hex'), hostBundleSHA)
    report('verified tarball installation', { adapter: lock.packages['node_modules/' + pkg].version,
      adapterSha256: sha(archive, 'sha256', 'hex'), hdsi: '1.0.1', koishi: '4.18.11', cli: cliVersion,
      cliSha256: sha(cliPath, 'sha256', 'hex'), node: process.version, platform: process.platform })

    process.chdir(project)
    for (const key of Object.keys(oldTemp)) process.env[key] = runtime
    h = await startHost(load, { live: true })
    const { Logger } = load('koishi')
    const logger = new Logger('hdsi-adapter-antigravity-acp')
    const previousLevel = logger.level
    let dispatched = 0
    const logTarget = { colors: 0, print(line) {
      if (line.includes('Dispatched ACP narrative prompt.')) dispatched++
    } }
    logger.level = Logger.DEBUG
    Logger.targets.push(logTarget)
    removeLogTarget = () => {
      const index = Logger.targets.indexOf(logTarget)
      if (index !== -1) Logger.targets.splice(index, 1)
      logger.level = previousLevel
    }
    const adapter = load(pkg)
    const baseline = h.app.interlude.getNarrator()
    const config = { owner, cliPath, model, timeout: 80_000 }
    const scope = h.app.plugin(adapter, config)
    const workspaces = () => readdirSync(runtime).filter(name => name.startsWith('hdsi-acp-'))
    assert.notEqual(h.app.interlude.getNarrator(), baseline)

    const first = 'proof' + token()
    await h.reply('请收到后只发送这个小写标记：' + first, first, owner.userId, 90_000)
    await h.delivered(first)
    const before = await h.app.interlude.getCanonicalStory()
    assert.ok((await h.app.interlude.recentEntries(before.id, 30))
      .some(entry => entry.kind === 'script' && entry.content.includes(first)))
    report('official ACP inference, parsed JSON, committed script and confirmed OneBot receipt', { turns: 1, model: model || 'CLI default' })

    const place = 'archive' + token()
    await h.applyWorldOverlay(before, '当前用于验收的地点字符串是 ' + place + '。')
    const expected = place + '|' + first
    await h.reply('请从当前世界 overlay 取验收地点，和上一轮你发过的小写标记用一个竖线连接。', expected, owner.userId, 90_000)
    await h.delivered(expected)
    const after = await h.app.interlude.getCanonicalStory()
    assert.ok(after.state.narrativeUpdateCount > before.state.narrativeUpdateCount)
    assert.ok((await h.app.interlude.recentEntries(after.id, 30))
      .some(entry => entry.kind === 'script' && entry.content.includes(expected)))
    assert.equal(h.calls.filter(call => /^native-(first|second)$/.test(call.model)).length, 0)
    assert.deepEqual(workspaces(), [])
    report('second official turn used the updated world overlay and HDSI-persisted previous reply', {
      confirmedPrivateReplies: 2, storyWrites: after.state.narrativeUpdateCount, conventionalMainCalls: 0,
    })

    const firstHook = h.app.interlude.getNarrator()
    scope.update({ ...config, timeout: 1000 }, true)
    assert.notEqual(h.app.interlude.getNarrator(), firstHook)
    const sent = h.sent.length
    const conventional = h.calls.length
    h.send('本轮用于本地超时验收。请写一段一千字的剧本再回复。')
    await waitFor(() => workspaces().length === 1, 'official CLI timeout workspace')
    await waitFor(() => workspaces().length === 0, 'official CLI timeout cleanup')
    assert.equal(h.sent.length, sent)
    assert.equal(h.calls.length, conventional)
    report('one-second deadline retired official CLI workspace without delivery or fallback')

    scope.update(config, true)
    const beforeCancel = dispatched
    h.send('本轮用于本地取消验收。请写一段一千字的剧本再回复。')
    await waitFor(() => dispatched > beforeCancel, 'official CLI prompt in flight', 20_000)
    await h.reply('interlude.acp.cancel', '已取消当前 Antigravity 叙事。')
    assert.deepEqual(workspaces(), [])
    assert.equal(h.sent.length, sent + 1)
    assert.equal(h.calls.length, conventional)
    report('owner cancellation command completed and retired official CLI workspace')

    h.app.registry.delete(adapter)
    assert.equal(h.app.interlude.getNarrator(), baseline)
    await h.reply('停用验收，请按宿主常规模型回话。', baseText)
    await h.delivered(baseText)
    assert.ok(h.calls.some(call => call.model === 'native-first'))
    await h.close()
    h = undefined
    assert.equal(sha(load.resolve(hostPkg), 'sha256', 'hex'), hostBundleSHA)
    npmRun(['uninstall', '--no-audit', '--no-fund', pkg])
    assert.equal(existsSync(join(project, 'node_modules', pkg)), false)
    assert.equal(load(hostPkg).version, '1.0.1')
    report('removed adapter, restored HDSI conventional delivery, uninstalled npm dependency')
  } finally {
    await h?.close()
    removeLogTarget?.()
    process.chdir(previous)
    for (const [key, value] of Object.entries(oldTemp)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(project, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
