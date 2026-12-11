import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { agent, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk'

const journal = process.argv[2]
const root = process.argv[process.argv.indexOf('--gemini-dir') + 1]
const sessionId = randomUUID()
let model = 'fixture-default'
let cancelled = false
function log(event, details = {}) {
  appendFileSync(journal, JSON.stringify({ event, pid: process.pid, root, sessionId, ...details }) + '\n')
}
function modelOption() {
  return { id: 'model', category: 'model', type: 'select', name: 'Model',
    currentValue: model, options: [{ group: 'fixture', name: 'Fixture', options: [
      { value: 'fixture-selected', name: 'Selected' }, { value: 'fixture-unconfirmed', name: 'Unconfirmed' },
    ] }] }
}
log('started')

const server = agent()
  .onRequest(methods.agent.initialize, ({ params }) => {
    assert.deepEqual(params.clientCapabilities.fs, { readTextFile: false, writeTextFile: false })
    assert.equal(params.clientCapabilities.terminal, false)
    return { protocolVersion: PROTOCOL_VERSION, agentCapabilities: { promptCapabilities: { image: process.argv[3] === 'true' } } }
  })
  .onRequest(methods.agent.session.new, ({ params }) => {
    assert.deepEqual(params.mcpServers, [])
    assert.equal(params.cwd, process.cwd())
    const settings = JSON.parse(readFileSync(join(root, 'agy', 'settings.json')))
    assert.equal(settings.toolPermission, 'strict')
    assert.ok(settings.permissions.deny.includes('command(*)'))
    const system = readFileSync(join(params.cwd, '.agents', 'agents', 'hdsi-narrator.md'), 'utf8')
    assert.ok(system.includes('tools: []'))
    assert.equal(process.env.HDSI_TEST_SECRET, undefined)
    log('new', { systemHasContract: system.includes('bubbleDelaySeconds') })
    return { sessionId, configOptions: [modelOption()] }
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
    if (params.value === 'fixture-selected') model = params.value
    return { configOptions: [modelOption()] }
  })
  .onNotification(methods.agent.session.cancel, () => {
    cancelled = true
    log('cancel')
  })
  .onRequest(methods.agent.session.close, () => {
    log('close')
    return {}
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
    assert.equal(params.sessionId, sessionId)
    assert.equal(params.prompt[0].type, 'text')
    const text = params.prompt[0].text
    const snapshot = JSON.parse(text)
    const marker = snapshot.case || [...text.matchAll(/FIXTURE-\d+-[a-z]+/g)].map(x => x[0]).sort().at(-1)
    const imageTypes = params.prompt.slice(1).map(image => {
      assert.equal(image.type, 'image')
      assert.ok(Buffer.from(image.data, 'base64').length > 8)
      assert.equal(image.uri, undefined)
      return image.mimeType
    })
    log('prompt', { marker, model, snapshot, imageTypes })
    const send = (str, id = sessionId, sessionUpdate = 'agent_message_chunk') => client.notify(methods.client.session.update, {
      sessionId: id, update: { sessionUpdate, content: { type: 'text', text: str } },
    })
    if (marker?.endsWith('permission')) {
      try {
        await client.request(methods.client.session.requestPermission, {
          sessionId, toolCall: { toolCallId: 'synthetic-permission', name: 'read_file' },
          options: [{ optionId: 'allow', kind: 'allow_once', name: 'Allow' }],
        })
      } catch { /* The declining client may close before the reply is flushed. */ }
      while (!cancelled) await delay(10)
      return { stopReason: 'cancelled' }
    }
    if (marker?.endsWith('hang')) {
      while (!cancelled) await delay(10)
      return { stopReason: 'cancelled' }
    }
    if (marker?.endsWith('slow')) {
      while (!cancelled && !existsSync(journal + '.release')) await delay(10)
      if (cancelled) return { stopReason: 'cancelled' }
    }
    if (marker?.endsWith('crash')) process.exit(42)
    if (marker?.endsWith('invalid')) {
      await send('invalid json')
      return { stopReason: 'end_turn' }
    }

    await send('ignored unrelated update', 'unrelated')
    await send('ignored thought', sessionId, 'agent_thought_chunk')
    const recovered = marker?.endsWith('recovery') && readFileSync(journal, 'utf8').split('\n')
      .filter(line => line.includes('"event":"prompt"') && line.includes('"marker":"' + marker + '"')).length > 1
    const reply = 'ACP-' + (marker || 'ok')
    let result = {
      script: '她给对方发了「' + reply + '」。',
      interaction: { seen: true, reply: { mode: 'immediate', content: reply,
        bubbleDelaySeconds: marker?.endsWith('recovery') && !recovered ? [0, 0] : [0] } },
    }
    if (snapshot.authoringWindow?.phase === 'advance') {
      const target = snapshot.ongoingThreads.participants?.[0]
      result = target ? { script: '她给对方发了消息：「<say id="contact">ACP-proactive</say>」。',
        crossConversationActions: [{ actionId: 'contact', participantId: target.id, mode: 'immediate' }],
      } : { script: '她合上借阅簿，收拾了柜台。' }
      if (target && marker?.endsWith('legacy')) {
        result.proactiveContact = { outcome: 'send-now', participantId: target.id }
      }
    }
    const payload = JSON.stringify(result)
    await send(payload.slice(0, 22))
    await send(payload.slice(22))
    return { stopReason: 'end_turn' }
  })
await server.connect(ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed
