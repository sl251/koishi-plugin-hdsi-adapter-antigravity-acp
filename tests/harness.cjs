const assert = require('node:assert/strict')
const { once } = require('node:events')
const { createServer } = require('node:http')
const { setTimeout: pause } = require('node:timers/promises')
const { crc32, deflateSync } = require('node:zlib')
const { WebSocketServer } = require('ws')
const { loadHost } = require('./installation.cjs')

const owner = { platform: 'onebot', selfId: '10000001', userId: '10000002' }
const other = '10000003'
const baseText = 'host-conventional-reply'
const oldPlace = 'lobbyfixture'
const newPlace = 'archivefixture'

function imageMessage(text, colors = [[255, 0, 0], [0, 0, 255], [0, 255, 0]]) {
  // Inline OneBot PNG. The pixels are the sole source of the color order.
  const width = colors.length * 80
  const height = 96
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8)
  const scanline = Buffer.from([0, ...colors.flatMap(color => Array.from({ length: 80 }, () => color).flat())])
  const chunk = (name, bytes) => {
    const payload = Buffer.concat([Buffer.from(name), bytes])
    const size = Buffer.alloc(4)
    size.writeUInt32BE(bytes.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(payload))
    return Buffer.concat([size, payload, crc])
  }
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(scanline)))), chunk('IEND', Buffer.alloc(0))])
  return [{ type: 'text', data: { text } }, { type: 'image', data: { url: 'data:image/png;base64,' + png.toString('base64') } }]
}

async function waitFor(check, label, timeout = 12_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await check()
    if (result) return result
    await pause(25)
  }
  assert.fail('Timed out waiting for ' + label)
}

function decision(text) {
  return {
    script: '她在纸上做了记号，然后给对方发了「' + text + '」。',
    interaction: { seen: true, reply: { mode: 'immediate', content: text, bubbleDelaySeconds: [0] } },
  }
}

async function seedProactive(h, story, summary) {
  const [participant] = await h.app.interlude.participants(story.id)
  const now = new Date()
  return h.app.database.create('interlude_intent', {
    storyId: story.id, participantId: participant.id, type: 'proactive-check', summary,
    notBefore: new Date(+now - 100), status: 'pending',
    payload: { expiresAt: new Date(+now + 600_000).toISOString() }, createdAt: now, updatedAt: now,
  })
}

async function startHost(load = loadHost, options = {}) {
  const { App, Universal } = load('koishi')
  const hdsi = load('koishi-plugin-hds-interlude')
  const app = new App({ prefix: [''], autoAuthorize: 4 })
  const sent = []
  const calls = []
  const sockets = new Set()
  let nextMessage = 2000000
  let socket

  // Conventional HDSI providers in the test use this loopback fixture.
  const upstream = createServer(async (req, res) => {
    try {
      const chunks = []
      for await (const part of req) chunks.push(part)
      const input = JSON.parse(Buffer.concat(chunks))
      const messages = input.messages || []
      const text = messages.map(message => JSON.stringify(message.content)).join('\n')
      calls.push({ model: input.model, body: input, path: req.url })
      res.setHeader('content-type', 'application/json')
      if (input.model === 'native-first' && text.includes('FAIL-CONVENTIONAL')) {
        res.writeHead(503).end(JSON.stringify({ error: { message: 'synthetic provider unavailable' } }))
        return
      }
      if (req.url.endsWith('/embeddings')) {
        res.end(JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }))
        return
      }
      const value = input.model === 'native-side'
        ? { scene: { summary: 'Conventional scene summary.' }, arc: { summary: 'Conventional arc summary.' }, facts: [], ok: true }
        : decision(baseText)
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) }, finish_reason: 'stop' }] }))
    } catch {
      res.writeHead(500).end('{}')
    }
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')

  // Exercise the actual OneBot adapter with a deterministic peer over WebSocket.
  const wire = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(wire, 'listening')
  wire.on('connection', peer => {
    socket = peer
    sockets.add(peer)
    peer.on('close', () => sockets.delete(peer))
    peer.on('message', raw => {
      const request = JSON.parse(String(raw))
      let data = {}
      if (request.action === 'get_login_info') {
        data = { user_id: Number(owner.selfId), nickname: 'HDSI Test Bot' }
      } else if (request.action === 'get_stranger_info') {
        data = { user_id: Number(request.params.user_id), nickname: 'Test Friend' }
      } else if (request.action === 'get_friend_list' || request.action === 'get_group_list') {
        data = []
      } else if (request.action === 'get_version_info') {
        data = { app_name: 'loopback-peer', app_version: '1', protocol_version: 'v11' }
      } else if (request.action === 'send_private_msg' || request.action === 'send_group_msg') {
        const { message, user_id, group_id } = request.params
        const text = typeof message === 'string' ? message : message.flatMap(
          segment => segment.type === 'text' ? [segment.data.text] : [],
        ).join('')
        data = { message_id: ++nextMessage }
        sent.push({ text: text.trim(), userId: String(user_id || ''), groupId: String(group_id || ''), id: data.message_id })
      }
      peer.send(JSON.stringify({ status: 'ok', retcode: 0, data, echo: request.echo }))
    })
  })

  const endpoint = 'http://127.0.0.1:' + upstream.address().port + '/v1/chat/completions'
  const provider = (model, uses) => ({
    id: model, enabled: true, endpoint, label: model, model, apiKey: '',
    useForMain: false, useForCompaction: false, useForAlter: false, ...uses,
  })
  const config = {
    mainPrompt: 'Write an ongoing fictional roleplay in Chinese. A live input is an event in the story.',
    model: {
      providers: options.noConventional ? [] : [
        provider('native-first', { useForMain: true }),
        provider('native-second', { useForMain: true }),
        provider('native-side', { useForMain: false, useForCompaction: true, useForAlter: true }),
        provider('native-embed', { useForMain: false, useForEmbedding: true }),
      ],
      formatPrompt: options.live
        ? [
          'This is a controlled story test. When there is visible dialogue, make one short immediate bubble with bubbleDelaySeconds:[0].',
          'When the user supplies a token, reply with the token alone. When asked for the current test location and previous token, reply with location then token separated by a vertical bar. Read the exact location from the current world overlay and the token from prior in-story chat.',
          'For a color-chart image, reply with the three colors in English lowercase in left-to-right order, joined by hyphens.',
          options.liveProactive
            ? 'For authoringWindow.phase advance, find the proactive test token in the world overlay and send that exact token to the one listed participant. Wrap it in a <say id="contact"> tag and use the HDSI 1.0.1 compatibility transport specified in the final system instructions.'
            : 'For authoringWindow.phase advance, narrate one short action at the library and do not contact anyone.',
          'Copy exact lowercase letters. In script use one brief prose sentence quoting any words actually sent. Output JSON.',
        ].join(' ')
        : '',
      embedding: { enabled: options.embedding === true, liveQuery: false },
      vision: { enabled: options.vision === true || options.live === true, mode: 'native' },
    },
    storyDefaults: { characterName: '阿青', characterProfile: '她看守一座虚构的图书馆。', world: '虚构的小镇。', location: oldPlace, timezone: 'Asia/Shanghai' },
    onebot: { willingnessPresetMigrated: !options.migrate },
    runtime: {
      autoCreate: true, userMessageDebounceSeconds: 0, autoAdvanceEnabled: false,
      ...options.runtime,
      typingBaseDelaySeconds: 0, typingMaxDelaySeconds: 0, typingJitterRatio: 0,
      narrativeRetryMaxAttempts: options.retryAttempts ?? 0, narrativeRetryDelaySeconds: 30,
    },
    memory: { enabled: true },
    alterSystem: { enabled: false },
    agency: { enabled: options.agency === true },
    deliveryPolicy: { proactivePerTargetDailyCap: options.agency ? 20 : 0, minimumRunIntervalMinutes: 0 },
    schedulePreplan: { enabled: false },
    timelineDirector: { enabled: false },
    logging: { level: options.logLevel ?? 'error', verbosity: options.logLevel ? 'diagnostic' : 'standard',
      colors: false, logScriptPreview: false, logModelResponse: false, logMessageContent: false },
  }

  function send(text, userId = owner.userId, groupId) {
    assert.ok(socket)
    const segment = { type: 'text', data: { text } }
    const group = Boolean(groupId)
    socket.send(JSON.stringify({
      time: Math.floor(Date.now() / 1000), self_id: Number(owner.selfId), post_type: 'message',
      message_type: group ? 'group' : 'private', sub_type: group ? 'normal' : 'friend', message_id: ++nextMessage,
      user_id: Number(userId), sender: { user_id: Number(userId), nickname: 'Test Friend' }, font: 0,
      message: typeof text === 'string' ? [segment] : text,
      raw_message: typeof text === 'string' ? text : '', ...(group ? { group_id: Number(groupId) } : {}),
    }))
  }

  async function reply(text, expected, userId = owner.userId, timeout = 12_000) {
    const previous = sent.length
    send(text, userId)
    return await waitFor(() => sent.slice(previous).find(item => item.userId === userId && item.text === expected),
      'private platform receipt', timeout)
  }

  async function delivered(text, userId = owner.userId) {
    const participantId = [owner.platform, owner.selfId, userId].join(':')
    return await waitFor(async () => {
      const story = await app.interlude.getCanonicalStory()
      return (await app.interlude.recentEntries(story.id, 40)).find(
        row => row.kind === 'character-message' && row.participantId === participantId && row.content === text,
      )
    }, 'confirmed HDSI delivery entry')
  }

  async function applyWorldOverlay(story, value) {
    // Seed a pending proposal in the test database, then use HDSI's ordinary apply path.
    const proposal = await app.database.create('interlude_state_patch', {
      storyId: story.id, participantId: '', target: 'world', path: 'world',
      proposedValue: value, evidence: 'Synthetic acceptance scenario.', confidence: 1,
      impact: 'minor', status: 'proposed', sourceEntryIds: [], createdAt: new Date(),
    })
    assert.equal(await app.interlude.applyAdminStatePatch(story, proposal.id), true)
    assert.ok((await app.interlude.getCanonicalStory()).state.settingOverlay.world.includes(value))
  }

  async function close() {
    await app.stop()
    for (const peer of sockets) peer.terminate()
    await new Promise(resolve => wire.close(resolve))
    await new Promise(resolve => upstream.close(resolve))
  }

  try {
    app.plugin(load('@koishijs/plugin-http').default)
    app.plugin(load('@koishijs/plugin-database-memory').default)
    app.plugin(load('koishi-plugin-adapter-onebot').default, {
      protocol: 'ws', selfId: owner.selfId, endpoint: 'ws://127.0.0.1:' + wire.address().port, responseTimeout: 3000,
    })
    app.plugin(hdsi, config)
    await app.start()
    await waitFor(() => socket && app.interlude && app.bots.some(bot => bot.status === Universal.Status.ONLINE),
      'HDSI and OneBot connection')
    return { app, config, hdsi, sent, calls, close, send, reply, delivered, applyWorldOverlay }
  } catch (error) {
    await close()
    throw error
  }
}

module.exports = { owner, other, baseText, oldPlace, newPlace, decision, imageMessage, seedProactive, startHost, waitFor }
