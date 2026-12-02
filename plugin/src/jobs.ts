/**
 * In-memory log jobs: a deploy or a test runs in the background and the dashboard polls its lines.
 * Nothing here survives a restart, which is right for one-off operations.
 */
import { randomUUID } from 'node:crypto'

export interface Job {
  id: string
  lines: string[]
  done: boolean
  ok: boolean | null
  exitCode: number | null
  startedAt: number
}

const FINISHED_RETENTION_MS = 30 * 60_000
const MAX_LINES = 4000

export class JobRegistry {
  private readonly jobs = new Map<string, Job>()

  create(): Job {
    const job: Job = { id: randomUUID(), lines: [], done: false, ok: null, exitCode: null, startedAt: Date.now() }
    this.jobs.set(job.id, job)
    this.prune()
    return job
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id)
  }

  append(job: Job, text: string): void {
    for (const line of text.split(/\r?\n/)) {
      if (line === '') continue
      if (job.lines.length >= MAX_LINES) job.lines.shift()
      job.lines.push(line)
    }
  }

  finish(job: Job, ok: boolean, exitCode: number | null): void {
    job.done = true
    job.ok = ok
    job.exitCode = exitCode
  }

  private prune(): void {
    const now = Date.now()
    for (const [id, job] of this.jobs) {
      if (job.done && now - job.startedAt > FINISHED_RETENTION_MS) this.jobs.delete(id)
    }
  }
}
