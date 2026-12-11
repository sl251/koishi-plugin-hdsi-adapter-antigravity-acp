export class AcpError extends Error {
  constructor(message: string, name = 'Error') {
    super(`ACP ${message}`)
    this.name = name
  }
}

// These errors precede session/prompt, so choosing the native route cannot replay a turn.
export class AcpImageUnavailable extends AcpError {}

const NOTICE_BYTES = 4096

export function diagnosticError(text: string, retry = false) {
  if (/\b401\b|\bunauthenticated\b|authentication[ _-]+required|not[ _-]+logged[ _-]+in|login[ _-]+required|sign[ _-]+in[ _-]+to[ _-]+continue|invalid[ _-]+(?:credentials?|token)|token (?:has )?expired/i.test(text)) {
    return new AcpError('authentication required')
  }
  if (/\bquota[ _-]+(?:exceeded|exhausted)|insufficient credits|(?:daily|monthly|account|subscription|billing).{0,80}(?:quota|limit|credits?).{0,40}(?:exceeded|exhausted|reached|depleted)/i.test(text)) {
    return new AcpError('account quota exhausted')
  }
  if (/\b429\b|resource_exhausted|too many requests|rate.limit|\b503\b|no capacity/i.test(text)) {
    return new AcpError('rate limited or upstream at capacity')
  }
  if (/certificate|\bTLS\b|\bx509\b/i.test(text)) return new AcpError('TLS error')
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|no such host|network is unreachable|the stream was interrupted|:\s*EOF\b/i.test(text) || (retry && /\bEOF\b/i.test(text))) {
    return new AcpError('network error')
  }
}

const RETRY = /^⚠\ufe0f? API error \(attempt (\d+)\):/
const RETRY_START = '⚠ API error (attempt '
const INTERRUPTED = '⚠ The stream was interrupted. Please continue'
const WRAPPED_URL = ['"http://', '"https://']
const TERMINAL_NOTICES = [
  ['agent execution terminated due to error.', 'upstream turn failed'],
  ['there was a network issue connecting to the server, please try again', 'network error'],
  ['our servers are experiencing high traffic right now, please try again in a minute', 'rate limited or upstream at capacity'],
] as const

export class NoticeFilter {
  private pending = ''
  private leading = ''
  private atLineStart = true
  private emitted = false
  private dropping = false
  private continuation = 0
  private diagnostic = ''
  private rateAttempt?: string
  error?: AcpError

  private appendDiagnostic(text: string) {
    const room = NOTICE_BYTES - Buffer.byteLength(this.diagnostic)
    if (room > 0) this.diagnostic += Buffer.from(text).subarray(0, room).toString('utf8').replace(/\uFFFD$/, '')
  }

  private classify() {
    this.error = diagnosticError(this.diagnostic, true) ?? new AcpError('upstream retry failed')
    if (/authentication required|account quota exhausted/.test(this.error.message)) throw this.error
    if (/\b429\b|resource_exhausted|too many requests/i.test(this.diagnostic)) {
      const attempt = RETRY.exec(this.diagnostic)?.[1]
      if (attempt && this.rateAttempt && attempt !== this.rateAttempt) throw this.error
      this.rateAttempt = attempt
    } else if (/\b503\b|unavailable|no capacity/i.test(this.diagnostic)) {
      this.rateAttempt = undefined
    }
  }

  feed(chunk: string, final = false): string {
    let input = this.pending + chunk
    let output = ''
    this.pending = ''
    while (input) {
      const index = input.indexOf('\n')
      const newline = index !== -1
      const line = newline ? input.slice(0, index) : input
      input = newline ? input.slice(index + 1) : ''
      const partial = !newline && !final && Buffer.byteLength(line) <= NOTICE_BYTES
      if (this.dropping) {
        this.appendDiagnostic(line)
        this.classify()
        if (Buffer.byteLength(this.diagnostic) >= NOTICE_BYTES) this.continuation = 0
        this.dropping = !newline && !final
        continue
      }
      if (this.atLineStart) {
        if (this.continuation) {
          if (WRAPPED_URL.some(prefix => line.startsWith(prefix))) {
            this.continuation--
            this.appendDiagnostic('\n' + line)
            this.classify()
            if (Buffer.byteLength(this.diagnostic) >= NOTICE_BYTES) this.continuation = 0
            this.dropping = !newline && !final
            continue
          }
          if (partial && WRAPPED_URL.some(prefix => prefix.startsWith(line))) {
            this.pending = line
            break
          }
          this.continuation = 0
        }
        const trimmed = line.trimStart().replace(/^⚠\ufe0f?[ \t]+/, '⚠ ')
        const head = trimmed.replace(/^⚠\ufe0f/, '⚠')
        const retry = RETRY.test(trimmed)
        if (retry || head.startsWith(INTERRUPTED)) {
          this.leading = ''
          this.diagnostic = ''
          this.appendDiagnostic(trimmed)
          this.continuation = retry && Buffer.byteLength(this.diagnostic) < NOTICE_BYTES ? 2 : 0
          this.classify()
          this.dropping = !newline && !final
          continue
        }
        const terminal = head.replace(/^⚠\s*(?:error:\s*)?/i, '').trim().replace(/\s+/g, ' ').toLowerCase()
        const match = TERMINAL_NOTICES.find(([notice]) => terminal === notice || terminal === notice + '.')
        if (match && (newline || final)) throw (match === TERMINAL_NOTICES[0] && this.error) || new AcpError(match[1])
        if (partial && (RETRY_START.startsWith(head) || INTERRUPTED.startsWith(head)
          || (head.startsWith(RETRY_START) && /^\d+\)?$/.test(head.slice(RETRY_START.length)))
          || (head.startsWith('⚠') && 'error:'.startsWith(terminal))
          || TERMINAL_NOTICES.some(([notice]) => (notice + '.').startsWith(terminal)))) {
          this.pending = line
          break
        }
        if (!this.emitted && newline && (line === '' || line === '\r') && this.leading.length < NOTICE_BYTES) {
          this.leading += line + '\n'
          continue
        }
      }
      const text = line + (newline ? '\n' : '')
      if (text.trim()) this.rateAttempt = undefined
      output += this.leading + text
      this.leading = ''
      this.emitted = true
      this.atLineStart = newline
    }
    if (final) {
      output += this.leading
      this.leading = ''
    }
    return output
  }
}
