/**
 * The deploy packer: the tarball is written by hand, so it is read back with the system `tar`
 * (what the server will use) and its contents are checked against the repository.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildAppTarball, deployTarget, tar } from '../src/deploy.ts'
import type { TargetConfig } from '../src/wire.ts'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const SSH_TARGET: TargetConfig = {
  name: 's',
  kind: 'ssh',
  serviceUrl: 'http://127.0.0.1:18766',
  sshHost: 's',
  remotePort: 18765,
  localPort: 18766,
  sshArgs: [],
  pythonBin: '',
  tasksDir: '',
  userTasksDir: '',
  runsDir: '',
  logDir: '',
}

function systemTar(args: string[], cwd: string): { status: number; stdout: string; stderr: string } | undefined {
  const done = spawnSync('tar', args, { cwd, encoding: 'utf8' })
  return done.error ? undefined : { status: done.status ?? -1, stdout: done.stdout, stderr: done.stderr }
}

/** Entry names of a ustar archive, read header by header. */
function entryNames(archive: Buffer): string[] {
  const names: string[] = []
  let offset = 0
  while (offset + 512 <= archive.length) {
    const header = archive.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const type = header[156]
    if (type === 0x30 || type === 0x35) names.push(header.subarray(0, 100).toString('utf8').replace(/\0[\s\S]*$/, ''))
    const size = Number.parseInt(header.subarray(124, 136).toString(), 8) || 0
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return names
}

describe('the deploy tarball', () => {
  it('is a ustar archive the system tar reads back byte for byte', (ctx) => {
    const dir = mkdtempSync(join(tmpdir(), 'era-tar-'))
    const content = Buffer.from('print("héllo")\n'.repeat(300), 'utf8') // longer than one block
    const archive = tar(
      [
        { name: 'python', data: Buffer.alloc(0), directory: true },
        { name: 'python/pyproject.toml', data: Buffer.from('[project]\nname = "era-runner"\n', 'utf8') },
        { name: 'python/data.bin', data: content },
      ],
      new Date('2026-12-01T00:00:00Z'),
    )
    expect(archive.length % 512).toBe(0)
    expect(archive.subarray(257, 262).toString()).toBe('ustar')
    expect(entryNames(archive)).toEqual(['python/', 'python/pyproject.toml', 'python/data.bin'])
    const probe = systemTar(['--version'], dir)
    if (probe === undefined) {
      ctx.skip()
      return
    }
    // What goes over the wire is the gzipped form, so that is what the server's tar sees.
    writeFileSync(join(dir, 'app.tgz'), gzipSync(archive))
    const listed = systemTar(['-tzf', 'app.tgz'], dir)
    expect(listed?.status, listed?.stderr).toBe(0)
    expect(listed?.stdout.trim().split('\n')).toEqual(['python/', 'python/pyproject.toml', 'python/data.bin'])
    const extracted = systemTar(['-xzf', 'app.tgz'], dir)
    expect(extracted?.status, extracted?.stderr).toBe(0)
    expect(readFileSync(join(dir, 'python', 'data.bin'))).toEqual(content)
    expect(readFileSync(join(dir, 'python', 'pyproject.toml'), 'utf8')).toBe('[project]\nname = "era-runner"\n')
  })

  it('packs the sources, the example programs and the built-in tasks, and nothing transient', () => {
    const files = entryNames(gunzipSync(buildAppTarball(repositoryRoot)))
    expect(files).toEqual(
      expect.arrayContaining([
        'python/pyproject.toml',
        'python/uv.lock',
        'python/src/era_runner/cli.py',
        'python/src/era_runner/vendor/era/futs.py',
        'python/src/era_runner/service/taskstore.py',
        'examples/scripted/01_ridge.py',
        'tasks/cpu_regression/task.yaml',
        'tasks/cpu_regression/data/.gitkeep',
      ]),
    )
    expect(files.some((name) => name.startsWith('python/tests') || name.startsWith('plugin'))).toBe(false)
    expect(files.filter((name) => ['.venv/', '.git/', '__pycache__/', 'node_modules/'].some((part) => name.includes(part)))).toEqual([])
  })

  it('refuses to deploy anything but an ssh target, and says so', async () => {
    const lines: string[] = []
    const outcome = await deployTarget({
      target: { ...SSH_TARGET, kind: 'local' },
      generatorKind: 'scripted',
      repoRoot: repositoryRoot,
      dataHome: join(tmpdir(), 'era-home'),
      log: (line) => lines.push(line),
    })
    expect(outcome).toEqual({ ok: false, exitCode: null })
    expect(lines).toEqual(['only ssh targets are deployed from here'])
  })
})
