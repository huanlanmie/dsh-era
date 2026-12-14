/**
 * Log jobs: a deploy or a test runs in the background and the dashboard polls its lines.
 *
 * A deploy is also written to disk as it goes. The job itself does not survive a restart of the
 * host — the process that ran it is gone — but its record does: what was deployed where, what it
 * had printed, and whether a restart cut it short. On the next start the record is read back, a
 * job that was still going is marked interrupted, and the dashboard asks the server what is true
 * of its service now, instead of showing a deploy "in progress" that nobody is running.
 *
 * Nothing here can fail a deploy: a record that cannot be written or read is doing without.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface Job {
  id: string
  lines: string[]
  done: boolean
  ok: boolean | null
  exitCode: number | null
  startedAt: number
  /** What the job was for. */
  kind: 'deploy' | 'test'
  /** A deploy: the machine the service was deployed to. */
  target: string
  /** A deploy: whether the server had a service when it began. */
  hadService: boolean
  /** A restart of the host cut it short: how it ended is not known here. */
  interrupted: boolean
}

export interface JobKind {
  kind?: 'deploy' | 'test'
  target?: string
  hadService?: boolean
}

export interface JobRegistryOptions {
  /** Where deploys are written to be read back after a restart; left out: memory only. */
  file?: string
  now?: () => number
  /** How long a save waits, so that a job printing fast is written once and not per line. */
  saveDelayMs?: number
}

const FINISHED_RETENTION_MS = 30 * 60_000
const MAX_LINES = 4000
/** How long a deploy is remembered across restarts of the host. */
const REMEMBERED_MS = 24 * 60 * 60_000

/** One job as it was written, with every field checked: a damaged record is skipped, never trusted. */
function readStored(item: unknown): Job | undefined {
  const record = item as Partial<Record<keyof Job, unknown>> | null
  if (typeof record !== 'object' || record === null) return undefined
  const { id, lines, done, ok, exitCode, startedAt, kind, target, hadService, interrupted } = record
  if (typeof id !== 'string' || typeof startedAt !== 'number' || typeof target !== 'string') return undefined
  if (kind !== 'deploy' && kind !== 'test') return undefined
  return {
    id,
    lines: Array.isArray(lines) ? lines.filter((line): line is string => typeof line === 'string').slice(-MAX_LINES) : [],
    done: done === true,
    ok: typeof ok === 'boolean' ? ok : null,
    exitCode: typeof exitCode === 'number' ? exitCode : null,
    startedAt,
    kind,
    target,
    hadService: hadService === true,
    // Read back as it was written: a deploy found cut short by one restart is still one by the next,
    // and does not turn into a deploy that merely ended without a result.
    interrupted: interrupted === true,
  }
}

export class JobRegistry {
  private readonly jobs = new Map<string, Job>()
  private readonly file: string | undefined
  private readonly now: () => number
  private readonly saveDelayMs: number
  private timer: NodeJS.Timeout | undefined
  private readonly flush = (): void => this.saveNow()

  constructor(options: JobRegistryOptions = {}) {
    this.file = options.file
    this.now = options.now ?? (() => Date.now())
    this.saveDelayMs = options.saveDelayMs ?? 300
    if (this.file !== undefined) process.once('exit', this.flush)
  }

  create(kind: JobKind = {}): Job {
    const job: Job = {
      id: randomUUID(),
      lines: [],
      done: false,
      ok: null,
      exitCode: null,
      startedAt: this.now(),
      kind: kind.kind ?? 'test',
      target: kind.target ?? '',
      hadService: kind.hadService === true,
      interrupted: false,
    }
    this.jobs.set(job.id, job)
    this.prune()
    // At once: a deploy that has begun is on record before its first line.
    this.saveNow()
    return job
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id)
  }

  /** The deploys that are remembered, newest first (finished, failed, or cut short by a restart). */
  list(): Job[] {
    return [...this.jobs.values()].filter((job) => job.kind === 'deploy').sort((a, b) => b.startedAt - a.startedAt)
  }

  append(job: Job, text: string): void {
    for (const line of text.split(/\r?\n/)) {
      if (line === '') continue
      if (job.lines.length >= MAX_LINES) job.lines.shift()
      job.lines.push(line)
    }
    if (job.kind === 'deploy') this.saveSoon()
  }

  finish(job: Job, ok: boolean, exitCode: number | null): void {
    job.done = true
    job.ok = ok
    job.exitCode = exitCode
    if (job.kind === 'deploy') this.saveSoon()
  }

  /**
   * Reads back what was written before a restart. A deploy that was still going then is marked
   * interrupted and is no longer "in progress": what became of the server is for the dashboard to
   * ask the server (its log is kept for the record).
   */
  restore(): void {
    if (this.file === undefined) return
    let stored: unknown
    try {
      stored = JSON.parse(readFileSync(this.file, 'utf8'))
    } catch {
      return // not there yet, or not readable: nothing is remembered
    }
    const items = (stored as { jobs?: unknown } | null)?.jobs
    if (!Array.isArray(items)) return
    for (const item of items) {
      const job = readStored(item)
      if (job === undefined || this.now() - job.startedAt > REMEMBERED_MS) continue
      if (!job.done) {
        job.done = true
        job.ok = null
        job.exitCode = null
        job.interrupted = true
      }
      this.jobs.set(job.id, job)
    }
    this.saveNow()
  }

  /** Writes the record now, whole: a reader finds the old one or the new one. */
  saveNow(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.file === undefined) return
    const since = this.now() - REMEMBERED_MS
    const jobs = this.list()
      .filter((job) => !job.done || job.startedAt >= since)
      .map((job) => ({ ...job }))
    const temporary = `${this.file}.tmp`
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(temporary, JSON.stringify({ version: 1, jobs }), 'utf8')
      renameSync(temporary, this.file)
    } catch {
      try {
        rmSync(temporary, { force: true })
      } catch {
        // Nothing left to clean up, or nothing to be done about it.
      }
    }
  }

  private saveSoon(): void {
    if (this.file === undefined) return
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.saveNow(), this.saveDelayMs)
    this.timer.unref?.()
  }

  private prune(): void {
    const now = this.now()
    for (const [id, job] of this.jobs) {
      if (job.done && now - job.startedAt > FINISHED_RETENTION_MS) this.jobs.delete(id)
    }
  }
}
