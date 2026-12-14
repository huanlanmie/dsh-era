/**
 * Reads the log of every deploy the panel knows to be going, whichever page is shown. The job
 * itself lives in the host; this keeps what was read of it in the panel's memory, so leaving the
 * servers page and coming back finds the deploy still going (and nobody starts a second one).
 *
 * A deploy the host remembers from before a restart of its own is not going any more: the process
 * that ran it is gone. Its log is read once; and when the record says it was cut short, the server
 * is asked what is true there now — which service answers, if any. Nothing is assumed from the
 * record alone: a server that cannot be asked leaves the question open. Each is read on its own
 * (deployread.ts): what was asked for is kept only while it is still waited for.
 */
import { useEffect, useRef } from 'react'
import type { EraSettingsView, TargetStatus } from '../../wire.ts'
import { describeError, type EraApi } from '../api.ts'
import { readSettled, waitingFor } from '../deployread.ts'
import { useStore } from '../hooks.ts'
import type { DeployMemory, PanelMemory } from '../memory.ts'

export function DeployWatcher({
  api,
  memory,
  reload,
  report,
  settings,
  targets,
}: {
  api: EraApi
  memory: PanelMemory
  reload: () => Promise<void>
  report: (error: unknown) => void
  settings: EraSettingsView | null
  targets: TargetStatus[]
}): null {
  const { deploys } = useStore(memory)
  // Which jobs are being read: a new line of one of them is not a new set of jobs.
  const active = Object.values(deploys).filter((job) => !job.done)
  const signature = active.map((job) => `${job.name}\n${job.jobId}`).join('|')
  const cursors = useRef(new Map<string, number>())

  useEffect(() => {
    if (signature === '') return
    let stopped = false
    const timer = setInterval(() => {
      for (const job of active) {
        const since = cursors.current.get(job.jobId) ?? 0
        void api
          .jobLog(job.jobId, since)
          .then((log) => {
            if (stopped) return
            cursors.current.set(job.jobId, log.until)
            // Appended to what is held now, not to what was held when this started reading.
            const lines = memory.get().deploys[job.name]?.lines ?? []
            memory.patchDeploy(job.name, { lines: [...lines, ...log.lines], done: log.done, ok: log.ok })
            if (log.done) void reload().catch(() => undefined)
          })
          .catch((error: unknown) => {
            if (stopped) return
            stopped = true
            clearInterval(timer)
            report(error)
          })
      }
    }, 1000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
    // The jobs are identified by `signature`; their lines change every second and do not restart this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, api, memory, reload, report])

  /*
   * The deploys that are over and still want a reading: one taken from the host's record (its log
   * was not read yet), or one the record says was cut short and whose server was not asked yet —
   * or is asked again, which is `checks` growing.
   */
  const settled = Object.values(deploys).filter((job) => job.done && (job.fromRecord || (job.interrupted && job.verdict === null)))
  const keyOf = (job: DeployMemory): string => `${job.jobId}\n${job.verdict === null ? job.checks : 'said'}`
  const settledSignature = `${settings === null ? 'no-settings' : 'settings'}|${settled.map(keyOf).join('|')}`
  const read = useRef(new Set<string>())

  useEffect(() => {
    if (settings === null) return
    // What a deploy installs is the local machine's own service: its version, and what it can do.
    const own = targets.find((target) => target.kind === 'local' && target.health)?.health ?? null
    const local = own === null ? null : { version: own.version, capabilities: own.capabilities }
    for (const job of settled) {
      const key = keyOf(job)
      if (read.current.has(key)) continue
      read.current.add(key)
      void readSettled(
        job,
        {
          log: (jobId) => api.jobLog(jobId, 0),
          test: (config) => api.testTarget(config),
          keepLines: (name, lines) => {
            memory.patchDeploy(name, { lines: [...lines], fromRecord: false })
          },
          say: (name, verdict) => memory.setDeployVerdict(name, verdict),
          current: () => waitingFor(job, memory.get().deploys[job.name]),
        },
        // A machine that is not configured any more cannot be asked.
        { config: settings.targets.find((item) => item.name === job.name), local },
      ).then((error) => {
        if (error !== null) report(error)
      })
    }
    // The jobs are identified by `settledSignature` (the settings being known is part of it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledSignature, api, memory, report, settings, targets])

  return null
}
