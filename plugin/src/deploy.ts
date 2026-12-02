/**
 * Deploying the ERA service to a server from the dashboard: pack the app here, push it over ssh
 * (no scp, no GitHub access on the server), run the install script there, stream its output.
 *
 * The tarball is written in code (a plain ustar archive) so nothing but `ssh` is needed on this
 * machine, and so paths with non-ASCII characters never meet a shell.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { EraClient } from './era-client.ts'
import { freeLoopbackPort, probeLogin, runSsh, scanHostKey, type SshTarget } from './ssh.ts'
import { SshTunnel } from './tunnels.ts'
import type { HealthResponse, TargetConfig, TargetTestReport } from './wire.ts'

/** Repository paths that make up the app on a server (sources, example programs, built-in tasks). */
const PACK_ROOTS = ['python/pyproject.toml', 'python/uv.lock', 'python/src', 'examples/scripted', 'tasks']
const SKIP_DIRS = new Set(['.venv', '__pycache__', '.git', 'node_modules', 'runs', 'logs'])
const MAX_FILE_BYTES = 16 * 1024 * 1024

export interface TarEntry {
  name: string
  data: Buffer
  directory?: boolean
}

function toPosix(path: string): string {
  return path.split('\\').join('/')
}

function collect(repoRoot: string): TarEntry[] {
  const entries: TarEntry[] = []
  const walk = (absolute: string, relative: string): void => {
    const info = statSync(absolute)
    if (info.isDirectory()) {
      entries.push({ name: relative, data: Buffer.alloc(0), directory: true })
      for (const name of readdirSync(absolute).sort()) {
        if (SKIP_DIRS.has(name)) continue
        walk(join(absolute, name), `${relative}/${name}`)
      }
      return
    }
    if (info.isFile() && info.size <= MAX_FILE_BYTES) {
      entries.push({ name: relative, data: readFileSync(absolute), directory: false })
    }
  }
  for (const root of PACK_ROOTS) {
    const absolute = join(repoRoot, ...root.split('/'))
    walk(absolute, root)
  }
  return entries
}

/** A ustar archive: 512-byte headers, octal fields, two zero blocks at the end. */
export function tar(entries: TarEntry[], mtime = new Date()): Buffer {
  const blocks: Buffer[] = []
  const stamp = Math.floor(mtime.getTime() / 1000).toString(8).padStart(11, '0')
  for (const entry of entries) {
    // Directories are stored the conventional way, with the trailing slash.
    const name = Buffer.from(entry.directory ? `${entry.name.replace(/\/+$/, '')}/` : entry.name, 'utf8')
    if (name.length > 100) throw new Error(`path too long for a ustar archive: ${entry.name}`)
    const header = Buffer.alloc(512)
    name.copy(header, 0)
    header.write(entry.directory ? '0000755' : '0000644', 100)
    header.write('0000000', 108)
    header.write('0000000', 116)
    header.write(entry.data.length.toString(8).padStart(11, '0'), 124)
    header.write(stamp, 136)
    header.write('        ', 148)
    header.write(entry.directory ? '5' : '0', 156)
    header.write('ustar', 257)
    header.write('00', 263)
    header.write('era', 265)
    header.write('era', 297)
    let sum = 0
    for (const byte of header) sum += byte
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
    blocks.push(header, entry.data)
    const pad = (512 - (entry.data.length % 512)) % 512
    if (pad > 0) blocks.push(Buffer.alloc(pad))
  }
  blocks.push(Buffer.alloc(1024))
  return Buffer.concat(blocks)
}

/** The gzipped app tarball of one repository checkout. */
export function buildAppTarball(repoRoot: string): Buffer {
  return gzipSync(tar(collect(repoRoot)))
}

export interface DeployOutcome {
  ok: boolean
  exitCode: number | null
}

/** Installs or updates the service on `target` (kind ssh) and restarts it there. */
export async function deployTarget(options: {
  target: TargetConfig
  generatorKind: string
  repoRoot: string
  dataHome: string
  /** The password to log in with, when the target uses one. */
  password?: string
  log: (line: string) => void
}): Promise<DeployOutcome> {
  const { target, repoRoot, log, dataHome } = options
  if (target.kind !== 'ssh') {
    log('only ssh targets are deployed from here')
    return { ok: false, exitCode: null }
  }
  const ssh: SshTarget & { dataHome: string } = { sshHost: target.sshHost, sshArgs: target.sshArgs, auth: target.auth ?? 'key', password: options.password, dataHome }
  log(`packing era-runner from ${repoRoot}`)
  const tarball = buildAppTarball(repoRoot)
  log(`app bundle: ${Math.round(tarball.length / 1024)} KB`)
  log(`uploading to ${target.sshHost}: ~/era/app.tgz`)
  const upload = await runSsh(ssh, 'mkdir -p ~/era/runs ~/era/logs && cat > ~/era/app.tgz', tarball, 300_000)
  if (upload.code !== 0) {
    log(upload.stderr.trim() || `upload failed (exit ${upload.code})`)
    return { ok: false, exitCode: upload.code }
  }
  const script = readFileSync(join(repoRoot, 'deploy', 'era-server-install.sh'), 'utf8').replace(/\r\n/g, '\n')
  log('installing on the server (uv, Python 3.12, dependencies) and starting the service')
  const install = await runSsh(
    ssh,
    `bash -s -- ${target.remotePort} ${options.generatorKind}`,
    Buffer.from(script, 'utf8'),
    900_000,
    log,
  )
  if (install.code !== 0) log(`install exited with code ${install.code}`)
  return { ok: install.code === 0, exitCode: install.code }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function pollHealth(client: EraClient, timeoutMs: number): Promise<HealthResponse | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      return await client.health()
    } catch {
      await sleep(500)
    }
  }
  return null
}

/**
 * Checks a target the way the "测试连接" button does: for ssh first the login (key or password),
 * then the service through a short-lived tunnel; the report says in plain words what to do next.
 * A server not met before gets its host key in the report, for the user to confirm or refuse.
 */
export async function testTarget(options: {
  target: TargetConfig
  /** Version of the local service, to tell whether the target needs an update. */
  localVersion: string | null
  pythonBinResolves: (pythonBin: string) => boolean
  dataHome: string
  /** The password to log in with, when the target uses one. */
  password?: string
}): Promise<TargetTestReport> {
  const { target } = options
  const messages: string[] = []
  if (target.kind === 'local') {
    const bin = target.pythonBin === '' ? 'era' : target.pythonBin
    if (!options.pythonBinResolves(bin)) {
      return {
        sshOk: true,
        sshDetail: '',
        serviceOk: false,
        health: null,
        versionMatches: null,
        messages: [`本机找不到启动服务的程序「${bin}」：在表单里填 era.exe 的完整路径`],
      }
    }
    messages.push('本机服务的启动程序可用；保存后插件会自动启动它')
    return { sshOk: true, sshDetail: '', serviceOk: false, health: null, versionMatches: null, messages }
  }
  if (target.kind === 'url') {
    const health = await pollHealth(new EraClient({ baseUrl: target.serviceUrl, timeoutMs: 3000 }), 4000)
    messages.push(health ? '服务正常' : `在 ${target.serviceUrl} 上没有找到 ERA 服务`)
    return { sshOk: true, sshDetail: '', serviceOk: health !== null, health, versionMatches: null, messages }
  }

  const ssh: SshTarget & { dataHome: string } = { sshHost: target.sshHost, sshArgs: target.sshArgs, auth: target.auth ?? 'key', password: options.password, dataHome: options.dataHome }
  const probe = await probeLogin(ssh)
  if (!probe.ok) {
    if (probe.reason === 'host-key') {
      // First contact: fetch the key so the fingerprint can be shown; nothing is trusted yet.
      const key = scanHostKey(target.sshHost, undefined, target.sshArgs)
      if (key !== undefined) {
        messages.push(`第一次连接这台服务器：指纹 ${key.fingerprint}。核对无误后勾选「信任」，再测试一次`)
        return { sshOk: false, sshDetail: probe.detail, serviceOk: false, health: null, versionMatches: null, messages, hostKey: key }
      }
    }
    const advice =
      probe.reason === 'denied'
        ? target.auth === 'password'
          ? '密码登录被拒绝：核对用户名和密码（需要短信或令牌的两步验证无法在这里完成）'
          : '免密登录未通过：把本机公钥加到服务器的 authorized_keys，或改用密码登录'
        : '登录没有成功'
    messages.push(advice)
    messages.push(probe.detail)
    return { sshOk: false, sshDetail: probe.detail, serviceOk: false, health: null, versionMatches: null, messages }
  }
  messages.push(target.auth === 'password' ? '密码登录正常' : '免密登录正常')

  const port = await freeLoopbackPort()
  const tunnel = new SshTunnel(
    { sshHost: target.sshHost, localPort: port, remotePort: target.remotePort, sshArgs: target.sshArgs, auth: target.auth ?? 'key', password: options.password },
    { dataHome: options.dataHome },
  )
  tunnel.start()
  try {
    const health = await pollHealth(new EraClient({ baseUrl: `http://127.0.0.1:${port}`, timeoutMs: 3000 }), 12_000)
    if (health === null) {
      messages.push('服务器上还没有 ERA 服务，或者它没有在运行：点「部署」安装并启动')
      return { sshOk: true, sshDetail: '', serviceOk: false, health: null, versionMatches: null, messages }
    }
    const matches = options.localVersion === null ? null : health.version === options.localVersion
    const gpus = health.gpus.map((gpu) => gpu.name).filter((name, index, all) => all.indexOf(name) === index)
    messages.push(
      `服务正常：${health.hostname || target.sshHost}，Python ${health.python}` +
        (gpus.length > 0 ? `，${health.gpus.length} 张 GPU（${gpus.join('、')}）` : ''),
    )
    if (matches === false) {
      messages.push(`服务器上的 ERA 是 ${health.version}，本机是 ${options.localVersion}：点「部署」更新`)
    }
    return { sshOk: true, sshDetail: '', serviceOk: true, health, versionMatches: matches, messages }
  } finally {
    tunnel.stop()
  }
}
