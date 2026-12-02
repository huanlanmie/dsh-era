/**
 * Password login through the real OpenSSH client, against an ssh server started for this test
 * (ssh2's server half; it is a development dependency, nothing ships).
 *
 * This is the one place the askpass chain is exercised end to end: OpenSSH is started without a
 * terminal, asks the helper, the helper prints the password from its environment, the server
 * accepts or refuses it.
 */
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Server } from 'ssh2'
import { SshTunnel } from '../src/tunnels.ts'
import { askpassHelper, freeLoopbackPort, probeLogin, runSsh, type SshTarget } from '../src/ssh.ts'

const PASSWORD = 'correct horse battery staple'
let server: Server
let port = 0
const home = mkdtempSync(join(tmpdir(), 'era-ssh-home-'))

// OpenSSH refuses to loop back to a known host under a changed key; this test connects to
// 127.0.0.1 on a throwaway port, whose key is not recorded anywhere.
beforeAll(async () => {
  server = new Server({ hostKeys: [hostKeyPem(join(home, 'host_key'))] }, (client: any) => {
    // OpenSSH tears down tunnels abruptly on stop, which raises ECONNRESET on the server socket.
    client.on('error', () => {})
    client.on('authentication', (context: any) => {
      if (context.method === 'password') {
        if (context.password === PASSWORD) {
          context.accept()
        } else {
          context.reject(['password'])
        }
        return
      }
      context.reject(['password'])
    })
    client.on('ready', () => {
      client.on('session', (accept: any) => {
        const session = accept()
        // The exec event is (accept, reject, info); this server only knows one command.
        session.on('exec', (acceptExec: any, _reject: unknown, info: any) => {
          const stream = acceptExec()
          const cmd = String(info.command ?? '')
          if (cmd.startsWith('echo ')) stream.write(`${cmd.slice(5)}\n`)
          stream.exit(0)
          stream.end()
        })
        // A TCP forwarding (the tunnel) is accepted so the tunnel reaches "up".
        client.on('tcpip', (accept: any, info: any) => {
          const upstream = accept()
          const target = createServer((socket) => socket.end(`port ${String(info.destPort)}`))
          target.listen(0, '127.0.0.1', () => {
            const address = target.address()
            upstream.write(`forwarded to ${(address as { port: number }).port}\n`)
            upstream.end()
            target.close()
          })
        })
      })
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()))
  port = (server.address() as { port: number }).port
}, 20_000)

afterAll(() => {
  server.close()
})

/** A throwaway host key for the test server, made by ssh-keygen (OpenSSH format, which ssh2 reads). */
function hostKeyPem(file: string): string {
  const made = spawnSync('ssh-keygen', ['-q', '-t', 'rsa', '-b', '2048', '-N', '', '-C', '', '-f', file], { encoding: 'utf8', windowsHide: true })
  if (made.error !== undefined || made.status !== 0) throw new Error('ssh-keygen is needed for this test')
  return readFileSync(file, 'utf8')
}

const target = (password: string): SshTarget & { dataHome: string } => ({
  sshHost: `tester@127.0.0.1`,
  sshArgs: ['-p', String(port), '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${join(home, 'known_hosts')}`],
  auth: 'password',
  password,
  dataHome: home,
})

describe('password login through OpenSSH and the askpass helper', () => {
  it('is refused for a wrong password and accepted for the right one', async () => {
    const refused = await probeLogin(target('wrong password'))
    expect(refused.ok).toBe(false)
    if (refused.ok === false) expect(refused.reason).toBe('denied')
    const accepted = await probeLogin(target(PASSWORD))
    expect(accepted).toEqual({ ok: true })
  })

  it('runs a command over the password login, with the password on no command line', async () => {
    const result = await runSsh(target(PASSWORD), 'echo hello')
    expect(result.code).toBe(0)
    expect(result.stdout.trim()).toBe('hello')
    expect(JSON.stringify(result)).not.toContain(PASSWORD)
  })

  it('keeps the tunnel up with a password login', async () => {
    const localPort = await freeLoopbackPort()
    const tunnel = new SshTunnel(
      { sshHost: `tester@127.0.0.1`, localPort, remotePort: 18765, sshArgs: ['-p', String(port), '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${join(home, 'known_hosts')}`], auth: 'password', password: PASSWORD },
      { dataHome: home },
    )
    tunnel.start()
    await new Promise((done) => setTimeout(done, 4500))
    expect(tunnel.getState()).toBe('up')
    tunnel.stop()
    expect(tunnel.getState()).toBe('stopped')
    expect(existsSync(askpassHelper(home))).toBe(true)
    expect(readFileSync(askpassHelper(home), 'utf8')).not.toContain(PASSWORD)
  })
})
