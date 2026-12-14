/**
 * The deploys the host remembers across restarts of itself (plugin/src/jobs.ts). A job is gone
 * with the process that ran it; its record is not — so a deploy that was going when DSH was
 * closed is still known afterwards, and is not shown as going.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { JobRegistry } from '../src/jobs.ts'

const made: string[] = []

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'era-jobs-'))
  made.push(path)
  return join(path, 'era', 'deploys.json')
}

function stored(file: string): { jobs: Array<Record<string, unknown>> } {
  return JSON.parse(readFileSync(file, 'utf8')) as { jobs: Array<Record<string, unknown>> }
}

afterEach(() => {
  for (const path of made.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('the deploys the host remembers', () => {
  it('puts a deploy on record as soon as it begins, and keeps what it printed and how it ended', () => {
    const file = folder()
    let now = 1_000_000
    const jobs = new JobRegistry({ file, now: () => now, saveDelayMs: 0 })
    const job = jobs.create({ kind: 'deploy', target: 'gpu', hadService: true })
    // Begun: on record before its first line, so a restart a second later still knows of it.
    expect(stored(file).jobs).toEqual([{ ...job }])
    now += 4000
    jobs.append(job, 'packing era-runner\nuploading 900 KB to gpu')
    jobs.finish(job, false, 1)
    jobs.saveNow()
    expect(stored(file).jobs).toEqual([
      {
        id: job.id,
        lines: ['packing era-runner', 'uploading 900 KB to gpu'],
        done: true,
        ok: false,
        exitCode: 1,
        startedAt: 1_000_000,
        kind: 'deploy',
        target: 'gpu',
        hadService: true,
        interrupted: false,
      },
    ])
    expect(jobs.list().map((one) => one.id)).toEqual([job.id])
    expect(jobs.get(job.id)?.done).toBe(true)
  })

  it('reads back a deploy that was going when the host was restarted, no longer as going', () => {
    const file = folder()
    let now = 1_700_000_000_000
    const before = new JobRegistry({ file, now: () => now, saveDelayMs: 0 })
    const going = before.create({ kind: 'deploy', target: 'gpu', hadService: true })
    before.append(going, 'packing era-runner\ninstalling on the server')
    now -= 60_000
    const failed = before.create({ kind: 'deploy', target: 'lab', hadService: false })
    before.append(failed, 'deploy failed')
    before.finish(failed, false, 3)
    now += 60_000
    before.create({ kind: 'test' })
    before.saveNow()

    // The restart: a new host, the same record, a moment later.
    now += 5_000
    const after = new JobRegistry({ file, now: () => now, saveDelayMs: 0 })
    after.restore()
    const [interrupted, old] = after.list()
    expect(interrupted).toMatchObject({
      id: going.id,
      target: 'gpu',
      hadService: true,
      done: true,
      ok: null,
      exitCode: null,
      interrupted: true,
      lines: ['packing era-runner', 'installing on the server'],
    })
    expect(old).toMatchObject({ id: failed.id, target: 'lab', done: true, ok: false, exitCode: 3, interrupted: false })
    // What is on record now says the same: a second restart changes nothing.
    expect(stored(file).jobs.map((one) => [one.id, one.interrupted, one.done])).toEqual([
      [going.id, true, true],
      [failed.id, false, true],
    ])

    // A second restart, an hour later: the same deploy is still one that was cut short, with its
    // log — not one that ended without a result, of which nothing could be asked.
    now += 60 * 60_000
    const onceMore = new JobRegistry({ file, now: () => now, saveDelayMs: 0 })
    onceMore.restore()
    const [still] = onceMore.list()
    expect(still).toMatchObject({ id: going.id, target: 'gpu', done: true, ok: null, exitCode: null, hadService: true, interrupted: true, lines: ['packing era-runner', 'installing on the server'] })
  })

  it('forgets what is old, skips what is damaged, and does without a record it cannot read', () => {
    const file = folder()
    let now = 1_700_000_000_000
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, 'not json at all', 'utf8')
    const jobs = new JobRegistry({ file, now: () => now, saveDelayMs: 0 })
    expect(() => jobs.restore()).not.toThrow()
    expect(jobs.list()).toEqual([])

    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        jobs: [
          42,
          null,
          { id: 'half' },
          { id: 'old', startedAt: now - 25 * 60 * 60_000, kind: 'deploy', target: 'gpu', done: false },
          { id: 'kept', startedAt: now - 1000, kind: 'deploy', target: 'gpu', done: true, ok: true },
        ],
      }),
      'utf8',
    )
    jobs.restore()
    expect(jobs.list().map((one) => one.id)).toEqual(['kept'])
    // The record is what is remembered, not more.
    expect(stored(file).jobs.map((one) => one.id)).toEqual(['kept'])
  })

  it('cannot fail a deploy over its own record', () => {
    // A "folder" that is a file: nothing can be written below it.
    const parent = join(dirname(folder()), '..', 'not-a-folder')
    writeFileSync(parent, 'a file, not a folder', 'utf8')
    const jobs = new JobRegistry({ file: join(parent, 'era', 'deploys.json'), saveDelayMs: 0 })
    const job = jobs.create({ kind: 'deploy', target: 'gpu' })
    expect(() => {
      jobs.append(job, 'a line')
      jobs.finish(job, true, 0)
      jobs.saveNow()
    }).not.toThrow()
    expect(job.lines).toEqual(['a line'])
  })

  it('holds what a job is for, and keeps only its last lines', () => {
    const jobs = new JobRegistry()
    const test = jobs.create()
    expect(test).toMatchObject({ kind: 'test', target: '', hadService: false, interrupted: false })
    expect(jobs.list()).toEqual([]) // only deploys are remembered for the dashboard
    const deploy = jobs.create({ kind: 'deploy', target: 'gpu', hadService: true })
    jobs.append(deploy, Array.from({ length: 5000 }, (_, index) => `line ${index}`).join('\n'))
    expect(deploy.lines).toHaveLength(4000)
    expect(deploy.lines.at(-1)).toBe('line 4999')
    expect(jobs.list().map((one) => one.id)).toEqual([deploy.id])
  })
})
