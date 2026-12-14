/** Both deployment paths use the Python release packer and the same remote installer. */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { EraClient } from './era-client.ts'
import { freeLoopbackPort, probeLogin, runSsh, scanHostKey, type SshTarget } from './ssh.ts'
import { SshTunnel } from './tunnels.ts'
import type { HealthResponse, TargetConfig, TargetTestReport } from './wire.ts'

export async function buildAppTarball(repoRoot: string, output: string): Promise<string> {
  const windows = process.platform === 'win32'
  const venv = join(repoRoot, 'python', '.venv', windows ? 'Scripts/python.exe' : 'bin/python')
  const python = existsSync(venv) ? venv : windows ? 'python' : 'python3'
  const { stdout } = await promisify(execFile)(
    python, ['-X', 'utf8', join(repoRoot, 'tools', 'era_bundle.py'), '--out', output],
    { cwd: repoRoot, windowsHide: true },
  )
  const digest = stdout.trim()
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('missing deployment bundle checksum')
  return digest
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
  const folder = await mkdtemp(join(tmpdir(), 'era-deploy-'))
  const archive = join(folder, 'app.tgz')
  const remote = `app-${randomUUID()}.tgz`
  let digest: string
  try {
    digest = await buildAppTarball(repoRoot, archive)
    log(`uploading ${Math.round((await stat(archive)).size / 1024)} KB to ${target.sshHost}`)
    const upload = await runSsh(ssh, `umask 077 && mkdir -p ~/era && cat > ~/era/${remote}`, createReadStream(archive), 900_000)
    if (upload.code !== 0) {
      log(upload.stderr.trim() || `upload failed (exit ${upload.code})`)
      return { ok: false, exitCode: upload.code }
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
  const script = readFileSync(join(repoRoot, 'deploy', 'era-server-install.sh'), 'utf8').replace(/\r\n/g, '\n')
  log('installing on the server (uv, Python 3.12, dependencies) and starting the service')
  const install = await runSsh(
    ssh,
    `bash -s -- ${target.remotePort} ${options.generatorKind === 'scripted' ? 'scripted' : 'openai'} '' ${remote} ${digest}`,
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
        // What to do about it is the page's to say (one action, after the user compared the fingerprint).
        messages.push(`第一次连接这台服务器，它的身份还没有被信任：指纹 ${key.fingerprint}`)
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
      messages.push('服务器上还没有 ERA 服务，或者它没有在运行')
      return { sshOk: true, sshDetail: '', serviceOk: false, health: null, versionMatches: null, messages }
    }
    const matches = options.localVersion === null ? null : health.version === options.localVersion
    const gpus = health.gpus.map((gpu) => gpu.name).filter((name, index, all) => all.indexOf(name) === index)
    messages.push(
      `服务正常：${health.hostname || target.sshHost}，Python ${health.python}` +
        (gpus.length > 0 ? `，${health.gpus.length} 张 GPU（${gpus.join('、')}）` : ''),
    )
    if (matches === false) {
      messages.push(`服务器上的 ERA 是 ${health.version}，本机是 ${options.localVersion}`)
    }
    return { sshOk: true, sshDetail: '', serviceOk: true, health, versionMatches: matches, messages }
  } finally {
    tunnel.stop()
  }
}
