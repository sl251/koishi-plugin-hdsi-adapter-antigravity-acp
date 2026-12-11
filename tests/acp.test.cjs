const assert = require('node:assert/strict')
const { test } = require('node:test')
const { loadAdapter } = require('./installation.cjs')
const { runAcp } = loadAdapter('lib/acp')
const { fixture } = require('./fixture.cjs')
const { waitFor } = require('./harness.cjs')

const system = 'Use bubbleDelaySeconds to indicate the delay for each reply.'
const request = (fx, mode, model = 'fixture-selected', signal = AbortSignal.timeout(8000)) =>
  runAcp(fx.command, system, JSON.stringify({ case: mode }), model, signal)

test('SDK handshake, announced group model, isolated snapshots and text-only updates', async t => {
  const fx = fixture(t)
  process.env.HDSI_TEST_SECRET = 'synthetic-parent-variable'
  t.after(() => { delete process.env.HDSI_TEST_SECRET })
  for (const mode of ['first', 'second']) {
    const result = JSON.parse(await request(fx, mode))
    assert.equal(result.interaction.reply.content, 'ACP-' + mode)
  }
  const prompts = fx.events().filter(event => event.event === 'prompt')
  assert.equal(new Set(prompts.map(turn => turn.sessionId)).size, 2)
  assert.deepEqual(prompts.map(turn => turn.model), ['fixture-selected', 'fixture-selected'])
  assert.equal(fx.events().filter(event => event.event === 'close').length, 2)
  fx.clean()
})

test('missing and unconfirmed model selections never send an ACP prompt', async t => {
  const fx = fixture(t)
  await assert.rejects(request(fx, 'first', 'absent'), /not advertised/)
  await assert.rejects(request(fx, 'first', 'fixture-unconfirmed'), /not confirmed/)
  assert.equal(fx.events().filter(event => event.event === 'prompt').length, 0)
  fx.clean()
})

test('explicit cancellation, permissions and deadline close the process without partial output', async t => {
  const fx = fixture(t)
  const controller = new AbortController()
  const cancelled = assert.rejects(request(fx, 'hang', '', controller.signal), { name: 'AbortError' })
  await waitFor(() => fx.events().some(event => event.event === 'prompt'), 'hanging ACP turn')
  controller.abort()
  await cancelled
  await assert.rejects(request(fx, 'permission'), /tool permission requested/)
  await assert.rejects(request(fx, 'hang', '', AbortSignal.timeout(2500)), { name: 'TimeoutError' })
  assert.equal(fx.events().filter(event => event.event === 'cancel').length, 3)
  fx.clean()
})

test('a dead CLI is retired and the next requested turn starts independently', async t => {
  const fx = fixture(t)
  await assert.rejects(request(fx, 'crash'), /ACP /)
  assert.equal(JSON.parse(await request(fx, 'second')).interaction.reply.content, 'ACP-second')
  assert.equal(fx.events().filter(event => event.event === 'prompt').length, 2)
  fx.clean()
})
