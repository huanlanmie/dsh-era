/**
 * Reaching a server over ssh, from the host half of the plugin.
 *
 * Two ways to authenticate. `key` is the user's own ssh setup (agent, ~/.ssh/config, keys) and
 * runs in batch mode: a server that asks for a password fails fast with a readable reason.
 * `password` is answered through an askpass helper — a tiny script the host writes beside its
 * settings, which prints an environment variable. OpenSSH calls it instead of prompting on a
 * terminal (SSH_ASKPASS_REQUIRE=force); the password lives only in the environment of that one
 * ssh process, never in a file or on a command line.
 *
 * First contact with a server: ssh refuses an unknown host key. `scanHostKey` fetches the key so
 * the dashboard can show its fingerprint; `trustHostKey` records it in a known_hosts file of the
 * plugin's own, which every ssh started here reads next to the user's.
 */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { pipeline, type Readable } from 'node:stream'

export interface SshResult {
  code: number
  stdout: string
  stderr: string
}

/** How to log in to one server: all the host half needs to know about a target for ssh. */
export interface SshTarget {
  sshHost: string
  sshArgs?: string[]
  auth?: 'key' | 'password'
  /** Only for `auth: 'password'`; the caller keeps it out of logs and files. */
  password?: string
}

/** Where the host keeps the askpass helper and the known_hosts file of the plugin. */
export interface SshHome {
  dataHome: string
}

const BASE = ['-o', 'ConnectTimeout=10', '-o', 'LogLevel=ERROR']

function quoteRemote(text: string): string {
  return `'${text.split("'").join("'\\''")}'`
}

/** A path as one shell word on the server; `~` means the login user's home there. */
function remotePathArg(raw: string): string {
  const text = raw.trim()
  if (text === '~' || text === '~/') return '"$HOME"'
  if (text.startsWith('~/')) return `"$HOME"/${quoteRemote(text.slice(2))}`
  return quoteRemote(text)
}

/** The askpass helper for this platform, written once; it contains no secret. */
export function askpassHelper(dataHome: string): string {
  const folder = join(dataHome, 'askpass')
  const windows = process.platform === 'win32'
  const file = join(folder, windows ? 'askpass.cmd' : 'askpass.sh')
  if (!existsSync(file)) {
    mkdirSync(folder, { recursive: true })
    const body = windows ? '@echo off\r\necho %ERA_SSH_PASSWORD%\r\n' : '#!/bin/sh\nprintf \'%s\\n\' "$ERA_SSH_PASSWORD"\n'
    writeFileSync(file, body, { encoding: 'utf8', mode: 0o700 })
  }
  return file
}

/** The known_hosts file of the plugin (`<data home>/known_hosts`), when there is one. */
export function pluginKnownHosts(dataHome: string): string | undefined {
  const file = join(dataHome, 'known_hosts')
  return existsSync(file) ? file : undefined
}

function userKnownHosts(): string | undefined {
  const file = join(homedir(), '.ssh', 'known_hosts')
  return existsSync(file) ? file : undefined
}

/** ssh options and environment for one target: batch mode for keys, askpass for passwords. */
export function sshInvocation(target: SshTarget, home: SshHome): { args: string[]; env: NodeJS.ProcessEnv } {
  const password = target.auth === 'password'
  const args = [
    ...BASE,
    ...(password
      ? ['-o', 'NumberOfPasswordPrompts=1', '-o', 'PreferredAuthentications=keyboard-interactive,password']
      : ['-o', 'BatchMode=yes']),
    ...(target.sshArgs ?? []),
  ]
  const known = [userKnownHosts(), pluginKnownHosts(home.dataHome)].filter((part): part is string => part !== undefined)
  // The plugin's file is read only when it exists: without one, ssh keeps its default behaviour.
  if (known.length > 1) args.unshift('-o', `UserKnownHostsFile=${known.join(' ')}`)
  const env: NodeJS.ProcessEnv = { ...process.env }
  if (password) {
    if (!target.password) throw new Error('password authentication was chosen but no password is available for this server')
    env.SSH_ASKPASS = askpassHelper(home.dataHome)
    env.SSH_ASKPASS_REQUIRE = 'force'
    env.DISPLAY = env.DISPLAY ?? ':0'
    env.ERA_SSH_PASSWORD = target.password
  }
  return { args, env }
}

/** `ssh <target> <remote command>`, optionally feeding `input` to its stdin. */
export function runSsh(
  target: SshTarget & SshHome,
  remote: string,
  input?: Buffer | Readable,
  timeoutMs = 120_000,
  onOutput?: (chunk: string) => void,
): Promise<SshResult> {
  return new Promise((resolve, reject) => {
    const { args, env } = sshInvocation(target, target)
    const child = spawn('ssh', [...args, target.sshHost, remote], {
      windowsHide: true,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      child.kill()
      if (!settled) {
        settled = true
        reject(new Error(`ssh ${target.sshHost}: timed out after ${Math.round(timeoutMs / 1000)}s`))
      }
    }, timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk
      onOutput?.(chunk)
    })
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk
      onOutput?.(chunk)
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error(`cannot run ssh (${error.message}); is an OpenSSH client installed and on PATH?`))
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code: code ?? -1, stdout, stderr })
    })
    if (input !== undefined && !Buffer.isBuffer(input)) {
      pipeline(input, child.stdin, (error) => {
        if (!error || settled || (error as NodeJS.ErrnoException).code === 'EPIPE') return
        settled = true
        clearTimeout(timer)
        child.kill()
        reject(error)
      })
    } else if (input !== undefined) {
      child.stdin.on('error', () => {
        // The remote side closed early; the exit code tells the story.
      })
      child.stdin.end(input)
    } else {
      child.stdin.end()
    }
  })
}

export type LoginProbe =
  | { ok: true }
  | { ok: false; reason: 'host-key'; detail: string }
  | { ok: false; reason: 'denied'; detail: string }
  | { ok: false; reason: 'other'; detail: string }

/** Whether `target` can be logged into right now, and if not, which of the three usual reasons it is. */
export async function probeLogin(target: SshTarget & SshHome): Promise<LoginProbe> {
  if (target.auth === 'password' && !target.password) {
    return { ok: false, reason: 'denied', detail: 'no password is available for this server: type it in the form' }
  }
  try {
    const result = await runSsh(target, 'true', undefined, 25_000)
    if (result.code === 0) return { ok: true }
    const text = `${result.stderr.trim()} ${result.stdout.trim()}`.trim()
    if (/host key verification failed|host key for .* has changed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(text)) {
      return { ok: false, reason: 'host-key', detail: text }
    }
    if (/permission denied|password|authentication failed|too many authentication failures/i.test(text)) {
      return {
        ok: false,
        reason: 'denied',
        detail:
          text ||
          (target.auth === 'password'
            ? 'the server refused the password'
            : 'the server refused the key: put this machine\'s public key in the server\'s authorized_keys, or switch to password authentication'),
      }
    }
    return { ok: false, reason: 'other', detail: text || `ssh exited with code ${result.code}` }
  } catch (error) {
    return { ok: false, reason: 'other', detail: error instanceof Error ? error.message : String(error) }
  }
}

export interface HostKey {
  /** The line as known_hosts wants it (`host keytype key`), under the name ssh will look up. */
  line: string
  /** `SHA256:` followed by the base64 digest; what the user compares with the server. */
  fingerprint: string
  /** The name the key is recorded under. */
  host: string
}

/** The fingerprint of a public key line, the way `ssh-keygen -l` prints it.
 *  Accepts `keytype key` or a whole known_hosts line (`host keytype key`). */
export function fingerprintOf(line: string): string {
  const parts = line.trim().split(/\s+/)
  const [type = '', key = ''] = parts.length >= 3 ? parts.slice(1, 3) : parts
  const blob = Buffer.from(key, 'base64')
  return `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')} ${type}`.trim()
}

/** The value of a `-o Name=value` (or `Name=value`) option in a target's extra ssh arguments. */
function sshOption(args: readonly string[] | undefined, name: string): string | undefined {
  const wanted = name.toLowerCase()
  for (let index = 0; index < (args?.length ?? 0); index += 1) {
    const arg = args?.[index] ?? ''
    if (arg === '-o' && index + 1 < (args?.length ?? 0)) {
      const [key = '', ...rest] = (args?.[index + 1] ?? '').split('=')
      if (key.toLowerCase() === wanted) return rest.join('=') || undefined
    } else if (arg.startsWith('-o') && arg.length > 2) {
      const [key = '', ...rest] = arg.slice(2).split('=')
      if (key.toLowerCase() === wanted) return rest.join('=') || undefined
    } else if (arg.startsWith(`${name}=`) && arg.toLowerCase().startsWith(`${name.toLowerCase()}=`)) {
      return arg.slice(name.length + 1) || undefined
    }
  }
  return undefined
}

/**
 * Asks the server for its public host keys (first contact: nothing is trusted yet).
 * The extra ssh options are honoured the way ssh does: `HostName` says which machine to ask,
 * `HostKeyAlias` says under which name its key is recorded.
 */
export function scanHostKey(
  host: string,
  port?: number,
  sshArgs?: string[],
): HostKey | undefined {
  const machine = sshOption(sshArgs, 'HostName') ?? host.split('@').at(-1) ?? host
  const alias = sshOption(sshArgs, 'HostKeyAlias')
  const scanPort = port !== undefined ? String(port) : sshOption(sshArgs, 'Port')
  const numeric = scanPort !== undefined && /^\d+$/.test(scanPort) ? Number(scanPort) : undefined
  const done = spawnSync(
    'ssh-keyscan',
    ['-T', '10', '-t', 'ed25519,ecdsa,rsa', ...(numeric === undefined ? [] : ['-p', String(numeric)]), machine],
    { encoding: 'utf8', timeout: 40_000, windowsHide: true },
  )
  if (done.error !== undefined || done.status !== 0) return undefined
  const line = done.stdout
    .split(/\r?\n/)
    .map((text) => text.trim())
    .find((text) => text !== '' && !text.startsWith('#'))
  if (line === undefined) return undefined
  // The record carries the name ssh will look the key up by.
  const [scanned, ...rest] = line.split(/\s+/)
  const recorded = alias === undefined ? line : [alias, ...rest].join(' ')
  return { line: recorded, fingerprint: fingerprintOf(line), host: alias ?? (scanned ?? machine) }
}

/** Records a host key the user decided to trust, in the plugin's known_hosts file. */
export function trustHostKey(dataHome: string, key: HostKey): void {
  mkdirSync(dataHome, { recursive: true })
  appendFileSync(join(dataHome, 'known_hosts'), `${key.line}\n`, { encoding: 'utf8', mode: 0o600 })
}

// ---- folders over ssh (the directory picker on a server without the service yet) --------------

export interface RemoteEntry {
  name: string
  path: string
  kind: 'dir' | 'file'
  size: null
}

export interface RemoteListing {
  path: string
  parent: string | null
  home: string
  entries: RemoteEntry[]
  truncated: boolean
}

const REMOTE_MAX_ENTRIES = 5000

/** One folder of the server, with a portable shell loop (names only). */
export async function listRemoteFolder(target: SshTarget & SshHome, raw: string, files = false): Promise<RemoteListing> {
  const folder = remotePathArg(raw)
  // `.* *` covers hidden names; entries that are neither file nor folder (sockets, dangling links) are skipped.
  const script =
    `cd -- ${folder} || exit 3; ` +
    `printf 'ERA_PATH=%s\\nERA_HOME=%s\\n' "$(pwd)" "$HOME"; ` +
    'for f in .* *; do if [ "$f" = . ] || [ "$f" = .. ]; then continue; fi; [ -e "$f" ] || [ -L "$f" ] || continue; ' +
    `if [ -d "$f" ]; then printf 'd\\t%s\\n' "$f"; elif [ -f "$f" ]; then printf 'f\\t%s\\n' "$f"; fi; done; true`
  const result = await runSsh(target, script, undefined, 30_000)
  if (result.code !== 0) {
    const text = (result.stderr.trim() || result.stdout.trim() || `exit ${result.code}`).split('\n')[0] ?? ''
    const error = new Error(text) as Error & { code?: string }
    error.code = /no such file or directory|not a directory/i.test(text)
      ? 'not-found'
      : /permission denied/i.test(text)
        ? 'forbidden'
        : 'unreachable'
    throw error
  }
  const lines = result.stdout.split(/\r?\n/)
  const path = lines.find((line) => line.startsWith('ERA_PATH='))?.slice(9) ?? raw
  const home = lines.find((line) => line.startsWith('ERA_HOME='))?.slice(9) ?? ''
  const entries: RemoteEntry[] = []
  let truncated = false
  for (const line of lines) {
    const match = /^([df])\t(.*)$/.exec(line)
    if (match === null) continue
    const marker = match[1] ?? ''
    const name = match[2] ?? ''
    if (name === '.' || name === '..') continue
    if (entries.length >= REMOTE_MAX_ENTRIES) {
      truncated = true
      break
    }
    if (!files && marker === 'f') continue
    entries.push({ name, path: joinPosix(path, name), kind: marker === 'd' ? 'dir' : 'file', size: null })
  }
  const parent = path.includes('/') && path !== '/' ? path.slice(0, Math.max(path.lastIndexOf('/'), 1)) : null
  return { path, parent, home, entries: sortEntries(entries), truncated }
}

/** Creates a folder on the server (with whatever parents it needs). */
export async function makeRemoteFolder(target: SshTarget & SshHome, raw: string): Promise<string> {
  const result = await runSsh(target, `mkdir -p -- ${remotePathArg(raw)} && cd -- ${remotePathArg(raw)} && pwd`, undefined, 30_000)
  if (result.code !== 0) {
    const text = (result.stderr.trim() || `exit ${result.code}`).split('\n')[0] ?? ''
    const error = new Error(text) as Error & { code?: string }
    error.code = /permission denied|read-only/i.test(text) ? 'forbidden' : 'bad-request'
    throw error
  }
  return result.stdout.trim().split(/\r?\n/).at(-1) ?? raw
}

function joinPosix(folder: string, name: string): string {
  return folder.endsWith('/') ? `${folder}${name}` : `${folder}/${name}`
}

export function sortEntries<T extends { name: string; kind: string }>(entries: T[]): T[] {
  return [...entries].sort(
    (a, b) => Number(a.kind !== 'dir') - Number(b.kind !== 'dir') || Number(a.name.startsWith('.')) - Number(b.name.startsWith('.')) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  )
}

/** A loopback port nobody is listening on right now (for a short-lived probe tunnel). */
export function freeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => (port > 0 ? resolve(port) : reject(new Error('no free loopback port'))))
    })
  })
}
