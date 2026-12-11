const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomBytes, randomInt } = require('node:crypto')
const { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { isAbsolute, join, resolve } = require('node:path')
const { owner, baseText, imageMessage, startHost, waitFor } = require('./harness.cjs')
const { installTarball, pkg, hostPkg, sha } = require('./installation.cjs')
const [archiveArg, cliPath, model = '', soakArg = '0'] = process.argv.slice(2)
const token = () => randomBytes(6).toString('hex').replace(/\d/g, digit => 'abcdefghij'[Number(digit)])
const report = (check, details = {}) => console.log(JSON.stringify({ check, ...details }))

async function main() {
  assert.ok(archiveArg && cliPath && isAbsolute(cliPath),
    'Usage: npm run test:live -- <adapter.tgz> <absolute official agy executable> [model ID] [extra turns (0-20)]')
  const soak = Number(soakArg)
  assert.ok(Number.isInteger(soak) && soak >= 0 && soak <= 20)
  const archive = resolve(archiveArg)
  const cliVersion = execFileSync(cliPath, ['--version'], { encoding: 'utf8', timeout: 15_000 }).trim()
  assert.match(cliVersion, /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/)
  const project = mkdtempSync(join(tmpdir(), 'hds-interlude-live-'))
  const runtime = join(project, 'runtime')
  const previous = process.cwd()
  const oldTemp = Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map(key => [key, process.env[key]]))
  let h
  let removeLogTarget
  const workspaces = () => readdirSync(runtime).filter(name => name.startsWith('hdsi-acp-'))
  try {
    mkdirSync(runtime)
    const { load, npmRun, verifyHost, version } = installTarball(project, archive)
    report('verified tarball installation', { adapter: version,
      adapterSha256: sha(archive, 'sha256', 'hex'), hdsi: '1.0.1', koishi: '4.18.11', cli: cliVersion,
      cliSha256: sha(cliPath, 'sha256', 'hex'), node: process.version, platform: process.platform })

    process.chdir(project)
    for (const key of Object.keys(oldTemp)) process.env[key] = runtime
    const testProactive = process.env.HDSI_LIVE_BACKGROUND === 'proactive'
    const testAdvance = testProactive || process.env.HDSI_LIVE_BACKGROUND === 'advance'
    h = await startHost(load, { live: true, liveProactive: testProactive,
      agency: testProactive, runtime: { allowProactiveMessages: testProactive } })
    const { Logger } = load('koishi')
    const logger = new Logger('hdsi-adapter-antigravity-acp')
    const previousLevel = logger.level
    let dispatched = 0
    const measurements = []
    const logTarget = { colors: 0, print(line) {
      if (line.includes('Dispatched ACP narrative prompt.')) dispatched++
      const marker = 'ACP turn completed '
      const index = line.indexOf(marker)
      if (index !== -1) measurements.push(JSON.parse(line.slice(index + marker.length)))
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
    const config = { owner, cliPath, model, timeout: 80_000,
      routes: { privateImages: true, advance: testAdvance, proactive: testProactive } }
    const scope = h.app.plugin(adapter, config)
    assert.notEqual(h.app.interlude.getNarrator(), baseline)
    h.send('interlude.acp.models')
    await waitFor(() => h.sent.some(item => item.text.includes('图片输入能力 已声明') && (!model || item.text.includes(model))),
      'official ACP model discovery (without a narrative prompt)', 20_000)
    assert.equal(dispatched, 0)
    assert.equal(h.calls.length, 0)
    report('official CLI advertised models and image support without a prompt')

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

    const colors = [['red', [255, 0, 0]], ['green', [0, 185, 0]], ['blue', [0, 0, 255]]]
    for (let index = colors.length - 1; index > 0; index--) {
      const other = randomInt(index + 1)
      const item = colors[index]
      colors[index] = colors[other]
      colors[other] = item
    }
    const colorOrder = colors.map(([name]) => name).join('-')
    await h.reply(imageMessage('请看图，从左到右按顺序说出英文颜色，用连字符连接。', colors.map(([, rgb]) => rgb)),
      colorOrder, owner.userId, 90_000)
    await h.delivered(colorOrder)
    assert.equal(measurements[2]?.imageCount, 1)
    report('official ACP inferred color order from a native OneBot image and delivered the result')

    const soakStarted = performance.now()
    for (let index = 0; index < soak; index++) {
      const marker = 'soak' + token()
      await h.reply('本轮只发送这个小写标记：' + marker, marker, owner.userId, 90_000)
      await h.delivered(marker)
      assert.equal(h.sent.filter(item => item.text === marker).length, 1)
      assert.deepEqual(workspaces(), [])
    }
    const extraTurnsWallMs = Math.round(performance.now() - soakStarted)
    if (testAdvance) {
      const story = await h.app.interlude.getCanonicalStory()
      const marker = testProactive ? 'contact' + token() : undefined
      if (marker) await h.applyWorldOverlay(story, 'The proactive test token to send is ' + marker + '.')
      await h.app.database.set('interlude_story', { id: story.id }, { cursorAt: new Date(Date.now() - 30 * 60_000) })
      const drafts = await h.app.interlude.advanceStory(story, true)
      const advanced = await h.app.interlude.getCanonicalStory()
      assert.ok(advanced.state.narrativeUpdateCount > story.state.narrativeUpdateCount)
      assert.equal(measurements.at(-1)?.task, marker ? 'proactive' : 'advance')
      if (marker) {
        await h.app.interlude.deliverMessages(advanced, drafts)
        await h.delivered(marker)
        report('official ACP authored proactive contact in an advance and HDSI confirmed delivery')
      } else {
        assert.deepEqual(drafts, [])
        report('official ACP committed a manually triggered story advance without delivery')
      }
    }
    assert.equal(h.calls.length, 0)
    assert.equal(dispatched, measurements.length)
    assert.equal(measurements.length, 3 + soak + Number(testAdvance))
    assert.equal(h.sent.length, 4 + soak + Number(testProactive), 'one receipt for each visible turn and command')
    report('timings and input size after confirmed delivery', {
      measurements, extraTurns: soak, extraTurnsWallMs,
      conventionalCalls: 0, activeWorkspaces: 0,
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
    verifyHost()
    npmRun(['uninstall', '--no-audit', '--no-fund', pkg])
    assert.equal(existsSync(join(project, 'node_modules', pkg)), false)
    assert.equal(load(hostPkg).version, '1.0.1')
    report('removed adapter, restored HDSI conventional delivery, uninstalled npm dependency')
  } finally {
    await h?.close()
    if (existsSync(runtime)) await waitFor(() => workspaces().length === 0, 'retirement of official ACP workspaces')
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
