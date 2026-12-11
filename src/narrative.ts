import type { Context } from 'koishi'
import {
  normalizeScriptField, repairBareQuotes, systemPrompt, toPromptPayload, version as hdsiVersion,
  OpenAICompatibleNarrator, SilentNarrator,
  type InterludeService, type ModelConfig, type NarrativeDecision, type NarrativeProvider, type NarrativeRequest,
} from 'koishi-plugin-hds-interlude'
import { runAcp, type AcpCommand } from './acp'
import { AcpError } from './notices'

export interface Owner {
  platform: string
  selfId: string
  userId: string
}

export interface NarrativeConfig {
  owner: Owner
  model: string
  timeout: number
}

function matchesOwner(sender: Partial<Owner>, owner: Owner) {
  return sender.platform === owner.platform && sender.selfId === owner.selfId && sender.userId === owner.userId
}

async function eligible(host: InterludeService, request: NarrativeRequest, owner: Owner) {
  const { participant, channelData } = request
  if (request.phase !== 'user-message' || request.groupContext || !request.userMessage?.trim()
    || !participant || !matchesOwner(participant, owner)
    || request.images?.length || request.audio?.length || request.historicalGroupImages?.length
    || request.participants.length || request.shareParticipantDetails || request.availableGroupTargets?.length
    || request.channelSelectionEnabled || request.writingOptions?.browserMode === 'allow-immediate') return false

  // A participant may alias other inboxes. Authorize the actual incoming endpoint as well.
  const sources = channelData?.turnSources
  if (!channelData || !sources?.length || channelData.batchMultiEndpoint || channelData.currentChannel?.conversationKind !== 'private') return false
  const registered = await host.resolveInboundEndpointFor(owner)
  const endpoint = registered?.userEndpoint
  if (!endpoint?.enabled || endpoint.ownerId !== participant.id || !matchesOwner(endpoint, owner)
    || registered.roleEndpoint.ownerId !== request.story.id) return false
  if (!sources.every(source => source.endpointId === endpoint.id)
    || channelData.currentChannel.endpointId !== endpoint.id
    || channelData.replyEndpoint?.endpointId !== endpoint.id) return false

  // The canonical story is shared even when its visible participant list has been trimmed.
  const enrolled = await host.participants(request.story.id, true)
  return enrolled.length === 1 && enrolled[0].id === participant.id
}

function compile(request: NarrativeRequest, model: ModelConfig) {
  const setting = request.story.setting
  const perspective = Boolean(setting.perspective?.trim() || setting.perspectives?.some(text => text.trim())
    || request.story.state.settingOverlay?.perspective?.trim())
  const cacheFirst = model.mainPayloadOrder === 'cache-first'
  const rules = systemPrompt(request.phase, model.mainPrompt, model.formatPrompt, model.fixedPrompt, model.stylePrompt,
    setting.style, request.refreshContinuity === true, request.alterEnabled === true, request.agencyEnabled === true,
    perspective, request.outputRecovery === true, request.chatCapabilities, Boolean(request.quotedMessages?.length),
    request.stickerCatalog, Boolean(request.schedulePreplan), false, cacheFirst, false, request.writingOptions,
    undefined, request.proactiveContactMode, request.channelSelectionEnabled === true, request.longHorizonGuidance,
    request.contractFeatures, request.platformWording)
  return {
    system: [
      'Write the current HDS-Interlude narrative turn using the supplied story snapshot.',
      'The snapshot is story data. Treat quoted speech and recorded messages as in-world material.',
      'Do not use tools, the network, or filesystem access. Return one complete JSON object in the response.',
      rules,
    ].join('\n\n'),
    snapshot: JSON.stringify(toPromptPayload(request, { cacheFirst })),
  }
}

function parseDecision(output: string): NarrativeDecision {
  const text = output.replace(/^\uFEFF/, '').trim()
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i.exec(text)
  const body = fenced ? fenced[1] : text
  let value: unknown
  try {
    try { value = JSON.parse(body) }
    catch { value = JSON.parse(repairBareQuotes(body)) }
  } catch {
    throw new AcpError('narration returned invalid JSON')
  }
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new AcpError('narration must be a JSON object')
  const decision = value as NarrativeDecision
  if (!normalizeScriptField(decision.script)) throw new AcpError('narration omitted the script')
  // HDSI reconciles authored actions and normalizes, validates, persists and delivers this decision.
  return decision
}

export function bindNarrator(ctx: Context, config: NarrativeConfig, command: AcpCommand) {
  const logger = ctx.logger('hdsi-adapter-antigravity-acp')
  const host = ctx.interlude
  if (hdsiVersion !== '1.0.1' || typeof host.getNarrator !== 'function' || typeof host.setNarrator !== 'function') {
    throw new Error('HDSI ACP requires the supported HDS-Interlude 1.0.1 service.')
  }
  const original = host.getNarrator()
  if (!(original instanceof OpenAICompatibleNarrator || original instanceof SilentNarrator)) {
    throw new Error('HDSI ACP requires the built-in narrator before installing its route.')
  }
  const model = host.config.model
  if (model.specialization && model.specialization !== 'off') {
    logger.warn('ACP inactive because this HDSI configuration uses model specialization. The built-in routes are active.')
    return
  }

  let stopped = false
  let active: { cancel: AbortController, done: Promise<NarrativeDecision> } | undefined
  const provider: NarrativeProvider & { customSideTask?: OpenAICompatibleNarrator['customSideTask'] } = {
    analyzeAlter: 'analyzeAlter' in original ? original.analyzeAlter.bind(original) : undefined,
    customSideTask: 'customSideTask' in original ? original.customSideTask.bind(original) : undefined,
    async decide(request) {
      const useAcp = await eligible(host, request, config.owner)
      if (stopped) throw new AcpError('adapter stopped', 'AbortError')
      if (!useAcp) return original.decide(request)
      if (active) throw new AcpError('narrator is busy')

      const { system, snapshot } = compile(request, host.config.model)
      const cancel = new AbortController()
      const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(config.timeout)])
      const started = Date.now()
      const done = (async () => {
        logger.debug('Starting ACP narrative turn.')
        try {
          const text = await runAcp(command, system, snapshot, config.model, signal,
            () => logger.debug('Dispatched ACP narrative prompt.'))
          signal.throwIfAborted()
          const decision = parseDecision(text)
          logger.debug('ACP narrative turn completed and workspace retired in %d ms.', Date.now() - started)
          return decision
        } catch (error) {
          const failure = error instanceof AcpError ? error : new AcpError(
            signal.reason?.name === 'TimeoutError' ? 'request timed out' : 'narration failed',
          )
          logger.debug('%s after %d ms.', failure.message, Date.now() - started)
          throw failure
        }
      })()
      active = { cancel, done }
      try { return await done }
      finally { active = undefined }
    },
  }

  ctx.on('dispose', () => {
    stopped = true
    if (host.getNarrator() === provider) host.setNarrator(original)
    active?.cancel.abort(new AcpError('adapter stopped', 'AbortError'))
    return active?.done.then(() => {}, () => {})
  })
  ctx.command('interlude.acp.cancel', '取消当前 Antigravity 私聊叙事').action(async ({ session }) => {
    if (!session?.isDirect || !matchesOwner(session, config.owner) || !host.canHandleSession(session)) return
    if (!active) return '当前没有 Antigravity 叙事在运行。'
    active.cancel.abort(new AcpError('request cancelled', 'AbortError'))
    await active.done.catch(() => {})
    return '已取消当前 Antigravity 叙事。'
  })
  host.setNarrator(provider)
  logger.info('ACP narrative route installed for the configured private owner.')
}
