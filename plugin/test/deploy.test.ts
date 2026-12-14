/** The actual SSH bundle, read back with the system tar used by the installer. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildAppTarball, deployTarget } from '../src/deploy.ts'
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

describe('the deploy tarball', () => {
  it('ships the verified original archive, matching manifest, installer and entries', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'era-deploy-'))
    try {
      const digest = await buildAppTarball(repositoryRoot, join(dir, 'app.tgz'))
      expect(digest).toMatch(/^[0-9a-f]{64}$/)
      const listed = systemTar(['-tzf', 'app.tgz'], dir)
      expect(listed?.status, listed?.stderr).toBe(0)
      const files = listed!.stdout.trim().split(/\r?\n/)
      expect(files).toEqual(expect.arrayContaining([
        'python/pyproject.toml', 'python/uv.lock', 'python/src/era_runner/service/entries.py',
        'examples/scripted/01_ridge.py', 'tasks/cpu_regression/task.yaml',
        'entries/official-futs-test.json', 'tools/era_upstream.py',
        'upstream/era.tar.gz', 'upstream/era.manifest.jsonl', 'deploy/switch_service.py',
      ]))
      expect(files.filter((name) => /(^|\/)(\.venv|\.git|__pycache__|node_modules|runs|logs)\//.test(name))).toEqual([])
      const extract = systemTar(['-xzf', 'app.tgz', 'upstream/era.tar.gz', 'upstream/era.manifest.jsonl'], dir)
      expect(extract?.status, extract?.stderr).toBe(0)
      const inner = systemTar(['-xzf', 'upstream/era.tar.gz', 'era/implementation/futs.py', 'era.manifest.jsonl'], dir)
      expect(inner?.status, inner?.stderr).toBe(0)
      expect(readFileSync(join(dir, 'era.manifest.jsonl')).equals(readFileSync(join(repositoryRoot, 'upstream/era.manifest.jsonl')))).toBe(true)
      expect(readFileSync(join(dir, 'upstream/era.manifest.jsonl')).equals(readFileSync(join(dir, 'era.manifest.jsonl')))).toBe(true)
      expect(readFileSync(join(dir, 'era/implementation/futs.py'))).toEqual(readFileSync(join(repositoryRoot, 'python/src/era_runner/vendor/era/futs.py')))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 180_000)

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
