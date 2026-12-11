const assert = require('node:assert/strict')
const { test } = require('node:test')
const { bindNarrator } = require('../lib/narrative')
const { fixture } = require('./fixture.cjs')
const { owner, other, baseText, oldPlace, newPlace, startHost, waitFor } = require('./harness.cjs')

function install(h, fx, timeout = 8000) {
  const plugin = {
    name: 'hdsi-acp-integration-fixture',
    inject: ['interlude'],
    apply(ctx) { bindNarrator(ctx, { owner, model: 'fixture-selected', timeout }, fx.command) },
  }
  return { plugin, scope: h.app.plugin(plugin) }
}

function prompts(fx) {
  return fx.events().filter(event => event.event === 'prompt')
}

test('official HDSI release persists and delivers complete private turns with the latest context', { timeout: 45_000 }, async t => {
  const fx = fixture(t)
  const h = await startHost()
  t.after(h.close)
  assert.equal(h.hdsi.version, '1.0.1')
  const initial = h.app.interlude.getNarrator()
  const { plugin } = install(h, fx)
  assert.notEqual(initial, h.app.interlude.getNarrator())
  await h.reply('FIXTURE-01-first', 'ACP-FIXTURE-01-first')
  await h.delivered('ACP-FIXTURE-01-first')
  const story = await h.app.interlude.getCanonicalStory()
  const written = await h.app.interlude.recentEntries(story.id, 20)
  assert.ok(written.some(row => row.kind === 'script' && row.content.includes('ACP-FIXTURE-01-first')))
  assert.ok(written.some(row => row.kind === 'character-message' && row.content === 'ACP-FIXTURE-01-first'))
  assert.ok(story.state.narrativeUpdateCount > 0)

  await h.app.interlude.updateSetting(story, { location: newPlace })
  await h.applyWorldOverlay(await h.app.interlude.getCanonicalStory(), 'worldstatefixture')
  assert.equal(await h.app.interlude.addAdminFact(story, 'world', 'memoryfixture'), true)
  await h.reply('FIXTURE-02-second', 'ACP-FIXTURE-02-second')
  await h.delivered('ACP-FIXTURE-02-second')
  const turns = prompts(fx)
  assert.deepEqual(turns.map(turn => turn.marker), ['FIXTURE-01-first', 'FIXTURE-02-second'])
  assert.notEqual(turns[0].sessionId, turns[1].sessionId)
  assert.ok(JSON.stringify(turns[0].snapshot).includes(oldPlace))
  assert.ok(JSON.stringify(turns[1].snapshot).includes(newPlace))
  assert.ok(JSON.stringify(turns[1].snapshot).includes('worldstatefixture'))
  assert.ok(JSON.stringify(turns[1].snapshot).includes('memoryfixture'))
  assert.equal(JSON.stringify(turns[1].snapshot).includes(oldPlace), false)
  assert.ok(JSON.stringify(turns[1].snapshot).includes('ACP-FIXTURE-01-first'))
  assert.equal(h.calls.filter(call => /^native-(first|second)$/.test(call.model)).length, 0)
  assert.ok(fx.events().filter(event => event.event === 'new').every(event => event.systemHasContract))

  h.app.registry.delete(plugin)
  assert.equal(h.app.interlude.getNarrator(), initial)
  await h.reply('after removing the adapter', baseText)
  await h.delivered(baseText)
  assert.equal(prompts(fx).length, 2)
  fx.clean()
})

test('a host without conventional providers can use ACP for the owner and retains its silent fallback', { timeout: 25_000 }, async t => {
  const fx = fixture(t)
  const h = await startHost(require, { noConventional: true })
  t.after(h.close)
  const original = h.app.interlude.getNarrator()
  assert.ok(original instanceof h.hdsi.SilentNarrator)
  const { plugin } = install(h, fx)
  await h.reply('FIXTURE-01-first', 'ACP-FIXTURE-01-first')
  await h.delivered('ACP-FIXTURE-01-first')
  h.app.registry.delete(plugin)
  assert.equal(h.app.interlude.getNarrator(), original)
  assert.equal(h.calls.length, 0)
  fx.clean()
})

test('HDSI performs its own output repair and keeps other users, side tasks and failover on native routes', { timeout: 45_000 }, async t => {
  const fx = fixture(t)
  const h = await startHost(require, { embedding: true })
  t.after(h.close)
  install(h, fx)
  await h.reply('FIXTURE-01-recovery', 'ACP-FIXTURE-01-recovery')
  await h.delivered('ACP-FIXTURE-01-recovery')
  assert.equal(prompts(fx).length, 2, 'HDSI requested exactly one structural repair')
  assert.notEqual(prompts(fx)[0].sessionId, prompts(fx)[1].sessionId)
  assert.equal(h.sent.filter(item => item.text === 'ACP-FIXTURE-01-recovery').length, 1)
  assert.equal(h.calls.filter(call => /^native-(first|second)$/.test(call.model)).length, 0)

  const story = await h.app.interlude.getCanonicalStory()
  await h.app.database.set('interlude_story', { id: story.id }, { cursorAt: new Date(Date.now() - 60 * 60_000) })
  await h.app.interlude.advanceStory(story, true)
  assert.equal(prompts(fx).length, 2)
  assert.ok(h.calls.some(call => call.model === 'native-first'))

  const beforeCompaction = h.calls.length
  assert.equal(await h.app.interlude.compactStory(await h.app.interlude.getCanonicalStory(), true), true)
  assert.ok(h.calls.slice(beforeCompaction).some(call => call.model === 'native-side'))
  const models = await h.app.interlude.modelProbeLines()
  assert.ok(models.some(line => line.includes('压缩 ✔')))
  assert.ok(h.calls.some(call => call.model === 'native-side'))
  assert.ok(h.calls.some(call => call.path.endsWith('/embeddings')))

  const prior = h.calls.length
  await h.reply('FAIL-CONVENTIONAL', baseText, other)
  await h.delivered(baseText, other)
  assert.deepEqual(h.calls.slice(prior).map(call => call.model).filter(x => x !== 'native-embed'), ['native-first', 'native-second'])
  assert.ok(h.sent.some(item => item.userId === other && item.text === baseText))
  assert.equal(prompts(fx).length, 2)

  await h.reply('owner is now on a multi-user story', baseText)
  await h.delivered(baseText)
  assert.equal(prompts(fx).length, 2)
  fx.clean()
})

test('malformed decisions never deliver and HDSI retains its native retry scheduling', { timeout: 30_000 }, async t => {
  const fx = fixture(t)
  const h = await startHost(require, { retryAttempts: 1 })
  t.after(h.close)
  install(h, fx)
  h.send('FIXTURE-01-invalid')
  const retry = await waitFor(async () => {
    const rows = await h.app.database.get('interlude_intent', { type: 'narrative-retry', status: 'pending' })
    return rows[0]
  }, 'HDSI native retry record')
  assert.equal(h.sent.length, 0)
  assert.equal(prompts(fx).length, 1)
  assert.equal(h.calls.filter(call => /^native-(first|second)$/.test(call.model)).length, 0)
  const story = await h.app.interlude.getCanonicalStory()
  assert.equal(story.id, retry.storyId)
  await h.reply('FIXTURE-02-second', 'ACP-FIXTURE-02-second')
  await h.delivered('ACP-FIXTURE-02-second')
  const result = await h.app.database.get('interlude_intent', { id: retry.id })
  assert.equal(result[0].status, 'cancelled')
  fx.clean()
})

test('manual cancellation, plugin reload, HDSI reload, and disable restore ownership', { timeout: 55_000 }, async t => {
  const fx = fixture(t)
  const h = await startHost()
  t.after(h.close)
  const original = h.app.interlude.getNarrator()
  const { plugin, scope } = install(h, fx)
  const firstHook = h.app.interlude.getNarrator()

  h.send('FIXTURE-01-hang')
  await waitFor(() => prompts(fx).some(turn => turn.marker === 'FIXTURE-01-hang'), 'active ACP prompt')
  await h.reply('interlude.acp.cancel', '已取消当前 Antigravity 叙事。')
  assert.ok(fx.events().some(event => event.event === 'cancel'))
  fx.clean()

  h.send('FIXTURE-02-hang')
  await waitFor(() => prompts(fx).some(turn => turn.marker === 'FIXTURE-02-hang'), 'ACP prompt before reload')
  scope.update({}, true)
  await waitFor(() => h.app.interlude.getNarrator() !== firstHook && h.app.interlude.getNarrator() !== original, 'replacement ACP hook')
  await waitFor(() => fx.events().filter(event => event.event === 'cancel').length === 2, 'reload cancellation')
  await h.reply('FIXTURE-03-reloaded', 'ACP-FIXTURE-03-reloaded')
  await h.delivered('ACP-FIXTURE-03-reloaded')

  const oldService = h.app.interlude
  const oldHook = oldService.getNarrator()
  h.app.registry.delete(h.hdsi)
  h.app.plugin(h.hdsi, h.config)
  await waitFor(() => h.app.interlude && h.app.interlude !== oldService && h.app.interlude.getNarrator() !== oldHook, 'rebuilt HDSI service')
  await h.reply('FIXTURE-04-hostreload', 'ACP-FIXTURE-04-hostreload')

  const current = h.app.interlude.getNarrator()
  h.app.registry.delete(plugin)
  assert.notEqual(h.app.interlude.getNarrator(), current)
  await h.reply('after plugin disabled', baseText)
  await h.delivered(baseText)
  assert.equal(prompts(fx).length, 4)
  fx.clean()
})
