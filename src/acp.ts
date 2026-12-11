import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import type * as Acp from '@agentclientprotocol/sdk' with { "resolution-mode": "import" }
import { AcpError, AcpImageUnavailable, diagnosticError, NoticeFilter } from './notices'
import { bounded, childEnvironment, cleanProcess, removeWorkspace } from './process'

export interface AcpCommand {
  file: string
  args?: string[]
}

const FRAME_BYTES = 1024 * 1024
const PROMPT_BYTES = 4 * FRAME_BYTES
const CLIENT_NAME = 'hdsi-antigravity-acp'
const AGENT_NAME = 'hdsi-narrator'
const WORKSPACE_PREFIX = 'hdsi-acp-'
const APP_DATA = 'agy'
const SETTINGS = {
  agentMode: '',
  toolPermission: 'strict',
  permissions: {
    deny: ['read_file(*)', 'write_file(*)', 'command(*)', 'unsandboxed(*)',
      'mcp(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)'],
  },
}
const AGENT_HEADER = [
  '---',
  'name: ' + AGENT_NAME,
  'description: Writes the current HDS-Interlude narrative turn.',
  'mainAgent: true',
  'subagent: false',
  'inheritMcp: false',
  'excludeDefaultComponents: true',
  'tools: []',
  'skills: []',
  '---',
].join('\n')

function publicError(error: unknown, stderr: string) {
  if (error instanceof AcpError) return error
  if (error instanceof Error && error.name === 'MessageTooLargeError') return new AcpError('frame limit exceeded')
  const detail = error instanceof Error ? error.message.slice(0, 8192) : ''
  return diagnosticError(detail + '\n' + stderr) ?? new AcpError('CLI request failed or transport closed')
}

async function prepareWorkspace(root: string, system: string) {
  const cwd = join(root, 'workspace')
  const agentDir = join(cwd, '.agents', 'agents')
  const settingsDir = join(root, APP_DATA)
  await mkdir(agentDir, { recursive: true, mode: 0o700 })
  await mkdir(settingsDir, { mode: 0o700 })
  await writeFile(join(settingsDir, 'settings.json'), JSON.stringify(SETTINGS), { mode: 0o600 })
  await writeFile(join(agentDir, AGENT_NAME + '.md'), AGENT_HEADER + '\n' + system + '\n', { mode: 0o600 })
  return cwd
}

function interrupted(signal: AbortSignal) {
  if (!signal.aborted) return
  if (signal.reason instanceof AcpError) return signal.reason
  return signal.reason?.name === 'TimeoutError'
    ? new AcpError('request timed out', 'TimeoutError')
    : new AcpError('request cancelled', 'AbortError')
}

type ModelOption = Extract<Acp.SessionConfigOption, { type: 'select' }>

// Model controls and the stdio framing are based on the ChatLuna ACP transport.
function modelDirectory(options: Acp.NewSessionResponse['configOptions']) {
  const config = options?.find((option): option is ModelOption =>
    option.category === 'model' && option.type === 'select' && !!option.id)
  const choices = config?.options.flatMap(option => 'options' in option ? option.options : [option]) ?? []
  return { config, choices }
}

export interface AcpTurnMetrics {
  startupMs: number
  inferenceMs: number
  cleanupMs: number
  systemBytes: number
  snapshotBytes: number
  imageCount: number
  contextTokens?: number
  contextLimit?: number
}

interface AcpTurnOptions {
  images?: Extract<Acp.ContentBlock, { type: 'image' }>[]
  beforePrompt?: () => Promise<void>
  onPrompt?: () => void
  onComplete?: (metrics: AcpTurnMetrics) => void
}

export function discoverAcp(command: AcpCommand, signal: AbortSignal) {
  return withAcpSession(command, 'HDS-Interlude narrator model discovery. No task will be submitted.', '', signal)
}

export async function runAcp(
  command: AcpCommand, system: string, snapshot: string, model: string, signal: AbortSignal, options: AcpTurnOptions = {},
) {
  const systemBytes = Buffer.byteLength(system)
  const snapshotBytes = Buffer.byteLength(snapshot)
  if (systemBytes + snapshotBytes > FRAME_BYTES) throw new AcpError('narrative input limit exceeded')
  const images = options.images ?? []
  const prompt: Acp.ContentBlock[] = [{ type: 'text', text: snapshot }, ...images]
  if (Buffer.byteLength(JSON.stringify(prompt)) > PROMPT_BYTES - 1024) {
    if (images.length) throw new AcpImageUnavailable('image inputs exceed the ACP prompt limit')
    throw new AcpError('narrative input limit exceeded')
  }
  const started = performance.now()
  const metrics: AcpTurnMetrics = {
    startupMs: 0, inferenceMs: 0, cleanupMs: 0, systemBytes, snapshotBytes, imageCount: images.length,
  }
  const result = await withAcpSession(command, system, model, signal, { prompt, metrics, started, options })
  metrics.cleanupMs = Math.round(performance.now() - started) - metrics.startupMs - metrics.inferenceMs
  options.onComplete?.(metrics)
  return result.text
}

async function withAcpSession(command: AcpCommand, system: string, model: string, signal: AbortSignal, turn?: {
  prompt: Acp.ContentBlock[]
  metrics: AcpTurnMetrics
  started: number
  options: AcpTurnOptions
}) {
  signal.throwIfAborted()
  const sdk = await import('@agentclientprotocol/sdk')
  signal.throwIfAborted()
  const root = await mkdtemp(join(tmpdir(), WORKSPACE_PREFIX))
  const cwd = await prepareWorkspace(root, system).catch(async error => {
    await removeWorkspace(root)
    throw error
  })
  if (signal.aborted) {
    await removeWorkspace(root)
    throw interrupted(signal)
  }

  const windows = process.platform === 'win32'
  let child: ChildProcessWithoutNullStreams
  try {
    child = spawn(command.file, [...(command.args ?? []), 'acp', '--gemini-dir', root,
      '--app-data-dir', APP_DATA, '--include-default-customizations=false', '--disable-telemetry', '--agent', AGENT_NAME], {
      cwd, env: childEnvironment(root), shell: false, detached: !windows, windowsHide: true,
    })
  } catch {
    await removeWorkspace(root)
    throw new AcpError('could not start the official CLI')
  }
  const exited = new Promise<boolean>(resolve => {
    child.once('exit', () => resolve(true))
    child.once('close', () => resolve(true))
  })
  let stderr = Buffer.alloc(0)
  child.stderr.on('data', (data: Buffer) => { stderr = Buffer.concat([stderr, data.subarray(-8192)]).subarray(-8192) })
  for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.on('error', () => {})

  let sessionId: string | undefined
  let prompting = false
  let acceptingText = false
  const stop = new AbortController()
  child.once('error', () => stop.abort(new AcpError('could not start the official CLI')))
  const callSignal = AbortSignal.any([signal, stop.signal])
  const requestOptions = { cancellationSignal: callSignal, stopWaitingOnCancel: true }

  const filter = new NoticeFilter()
  const output: string[] = []
  let textBytes = 0
  let framesBytes = 0
  let frames = 0
  let lineBytes = 0
  const stdout = Readable.toWeb(child.stdout, { strategy: {
    highWaterMark: 64 * 1024, size: (data: Buffer) => data.byteLength,
  } }) as ReadableStream<Uint8Array>
  const input = stdout.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(data, controller) {
      framesBytes += data.byteLength
      for (const byte of data) {
        if (byte === 10) {
          frames++
          lineBytes = 0
        } else if (++lineBytes > FRAME_BYTES) {
          throw new AcpError('frame limit exceeded')
        }
      }
      if (framesBytes > 16 * FRAME_BYTES || frames > 32_768) throw new AcpError('incoming traffic limit exceeded')
      controller.enqueue(data)
    },
  }))
  const { methods } = sdk
  const connection = sdk.client({ name: CLIENT_NAME })
    .onRequest(methods.client.session.requestPermission, () => {
      stop.abort(new AcpError('tool permission requested in text-only narration'))
      return { outcome: { outcome: 'cancelled' } }
    })
    .onNotification(methods.client.session.update, ({ params: { sessionId: updated, update } }) => {
      if (callSignal.aborted) return
      if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
        stop.abort(new AcpError('unexpected tool activity in text-only narration'))
        return
      }
      if (!turn || !acceptingText || updated !== sessionId) return
      if (update.sessionUpdate === 'usage_update' && Number.isSafeInteger(update.used) && update.used >= 0
        && Number.isSafeInteger(update.size) && update.size >= update.used) {
        turn.metrics.contextTokens = update.used
        turn.metrics.contextLimit = update.size
      }
      if (update.sessionUpdate !== 'agent_message_chunk' || update.content.type !== 'text') return
      try {
        textBytes += Buffer.byteLength(update.content.text)
        if (textBytes > 2 * FRAME_BYTES || output.length >= 16_384) throw new AcpError('response text limit exceeded')
        output.push(filter.feed(update.content.text))
      } catch (error) {
        stop.abort(error)
      }
    })
    .connect(sdk.ndJsonStream(Writable.toWeb(child.stdin), input, { maxMessageBytes: PROMPT_BYTES }))
  void exited.then(async () => {
    if (!await bounded(connection.closed.then(() => true), 150)) {
      connection.close(new AcpError('transport closed'))
    }
  })
  const agent = connection.agent

  try {
    const init = await agent.request(methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientInfo: { name: CLIENT_NAME, version: '0.1.0-rc.2' },
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    }, requestOptions)
    if (init.protocolVersion !== sdk.PROTOCOL_VERSION) throw new AcpError('unexpected protocol version')

    const supportsImages = init.agentCapabilities?.promptCapabilities?.image === true
    if (turn?.metrics.imageCount && !supportsImages) {
      throw new AcpImageUnavailable('this CLI did not advertise image input')
    }
    const session = await agent.request(methods.agent.session.new, { cwd, mcpServers: [] }, requestOptions)
    if (!session.sessionId?.trim() || Buffer.byteLength(session.sessionId) > 512) throw new AcpError('invalid session ID')
    sessionId = session.sessionId

    const { config, choices } = modelDirectory(session.configOptions)
    const directory = { currentModel: config?.currentValue, models: choices.map(choice => choice.value), supportsImages }
    if (!turn) return { ...directory, text: '' }
    if (model && model !== config?.currentValue) {
      if (!config || !choices.some(choice => choice.value === model)) throw new AcpError('requested model was not advertised')
      const selected = await agent.request(methods.agent.session.setConfigOption, {
        sessionId, configId: config.id, value: model,
      }, requestOptions)
      if (!selected.configOptions?.some(option => option.id === config.id && option.type === 'select' && option.currentValue === model)) {
        throw new AcpError('model selection was not confirmed')
      }
    }

    await turn.options.beforePrompt?.()
    callSignal.throwIfAborted()
    acceptingText = true
    // A new session receives the complete, current HDSI snapshot in a single turn.
    prompting = true
    const promptStarted = performance.now()
    turn.metrics.startupMs = Math.round(promptStarted - turn.started)
    turn.options.onPrompt?.()
    const result = await agent.request(methods.agent.session.prompt, {
      sessionId, prompt: turn.prompt,
    }, requestOptions)
    turn.metrics.inferenceMs = Math.round(performance.now() - promptStarted)
    prompting = false
    callSignal.throwIfAborted()
    if (result.stopReason !== 'end_turn') throw new AcpError('turn did not end normally')
    output.push(filter.feed('', true))
    const text = output.join('').trim()
    if (!text) throw filter.error ?? new AcpError('turn returned no text')
    return { ...directory, text }
  } catch (error) {
    throw interrupted(callSignal) ?? publicError(error, stderr.toString('utf8'))
  } finally {
    acceptingText = false
    try {
      if (sessionId && !connection.signal.aborted) {
        if (prompting) {
          await bounded(agent.notify(methods.agent.session.cancel, { sessionId }).catch(() => {}), 250)
        }
        await bounded(agent.request(methods.agent.session.close, { sessionId }).catch(() => {}), 400)
      }
    } finally {
      try { await cleanProcess(child, exited, root) }
      finally { connection.close() }
    }
  }
}
