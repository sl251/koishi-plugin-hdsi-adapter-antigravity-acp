import { execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { addAbortListener } from 'node:events'
import { rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { AcpError } from './notices'

const WINDOWS = process.platform === 'win32'

export function childEnvironment(root: string): NodeJS.ProcessEnv {
  const common = /^(PATH|HOME|USER|LOGNAME|LANG|LANGUAGE|LC_[A-Z_]+|TZ|SSL_CERT_FILE|SSL_CERT_DIR|CURL_CA_BUNDLE|REQUESTS_CA_BUNDLE|NODE_EXTRA_CA_CERTS)$/
  const windows = /^(SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|PATHEXT|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|COMMONPROGRAMFILES|APPDATA|LOCALAPPDATA|USERPROFILE|HOMEDRIVE|HOMEPATH)$/
  const unix = /^(XDG_RUNTIME_DIR|XDG_(?:CONFIG|DATA|CACHE|STATE)_HOME|XDG_(?:CONFIG|DATA)_DIRS|DBUS_SESSION_BUS_ADDRESS|DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|__CF_USER_TEXT_ENCODING)$/
  const proxies = /^(HTTP|HTTPS|ALL|NO)_PROXY$/i
  const env: NodeJS.ProcessEnv = { TEMP: root, TMP: root, TMPDIR: root }
  for (const [key, value] of Object.entries(process.env)) {
    const name = WINDOWS ? key.toUpperCase() : key
    if (value !== undefined && (common.test(name) || proxies.test(name) || (WINDOWS ? windows : unix).test(name))) {
      env[name] = value
    }
  }
  return env
}

export function bounded<T>(operation: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    void operation.then(value => {
      clearTimeout(timer)
      resolve(value)
    }, error => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

export async function untilAborted<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  let listener!: ReturnType<typeof addAbortListener>
  const cancelled = new Promise<never>((_, reject) => {
    listener = addAbortListener(signal, () => reject(signal.reason))
  })
  try { return await Promise.race([operation(), cancelled]) }
  finally { listener[Symbol.dispose]() }
}

function signalGroup(pid: number, signal: NodeJS.Signals) {
  try {
    process.kill(-pid, signal)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false
    throw new AcpError('process tree cleanup failed')
  }
}

function runWindowsUtility(file: string, args: string[], timeout: number): Promise<number | undefined> {
  const systemRoot = process.env.SystemRoot ?? process.env.WINDIR
  if (!systemRoot || !isAbsolute(systemRoot)) return Promise.resolve(undefined)
  return new Promise(resolve => {
    execFile(join(systemRoot, 'System32', file), args, {
      windowsHide: true, shell: false, timeout, maxBuffer: 16_384,
    }, error => resolve(error ? (typeof error.code === 'number' ? error.code : undefined) : 0))
  })
}

export async function removeWorkspace(root: string) {
  try {
    await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  } catch {
    throw new AcpError('workspace cleanup failed')
  }
}

export async function cleanProcess(child: ChildProcessWithoutNullStreams, exited: Promise<boolean>, root: string) {
  const pid = child.pid
  try {
    let treeFailed = false
    if (pid && WINDOWS) {
      // Only address a live, owned tree root. An exited PID can be recycled.
      if (child.exitCode === null && child.signalCode === null) {
        const result = await runWindowsUtility('taskkill.exe', ['/PID', String(pid), '/T', '/F'], 1500)
        treeFailed = result !== 0 && child.exitCode === null && child.signalCode === null
      }
    } else if (pid && signalGroup(pid, 'SIGTERM')) {
      await bounded(exited, 300)
      signalGroup(pid, 'SIGKILL')
    }
    if (pid && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    if (!await bounded(exited, 1000)) {
      child.unref()
      throw new AcpError('process cleanup timed out')
    }
    if (treeFailed) throw new AcpError('process tree cleanup failed')
  } catch (error) {
    throw error instanceof AcpError ? error : new AcpError('process tree cleanup failed')
  } finally {
    child.stdin.destroy()
    child.stdout.destroy()
    child.stderr.destroy()
    await removeWorkspace(root)
  }
}
