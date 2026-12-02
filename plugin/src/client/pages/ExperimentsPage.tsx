import type { ReactElement } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CandidateDetail, CreateRunRequest, EraEvent, RunSummary, TaskSummary } from '../../wire.ts'
import type { EraLocaleKey } from '../locales.ts'
import { describeError } from '../api.ts'
import { emptyView, foldEvents, rowById, type RunView } from '../../viewmodel.ts'
import { CandidatePanel } from '../components/CandidatePanel.tsx'
import { Field } from '../components/Field.tsx'
import { Kpis } from '../components/Kpis.tsx'
import { ProgressList } from '../components/ProgressList.tsx'
import { Scatter, toPoints } from '../components/Scatter.tsx'
import { gpuSummary } from '../format.ts'
import type { PageProps, RunRef } from '../EraPanel.tsx'
import styles from '../EraPanel.module.css'

const LAST_RUN_KEY = 'dsh-era:last-run'
const LAST_TARGET_KEY = 'dsh-era:last-target'
const DEFAULT_POLL_MS = 3000
/** The runs list is refreshed every Nth poll (each poll already refreshes the selected run). */
const LIST_EVERY_N_POLLS = 6

/** One run plus the target it lives on (the runs of all targets merge into one list). */
type RunEntry = RunSummary & { target: string }

/** Read every event of a run from the start (used on refresh so the view equals the log). */
async function readAllEvents(api: PageProps['api'], runId: string, target: string | undefined): Promise<EraEvent[]> {
  const events: EraEvent[] = []
  let since = 0
  for (;;) {
    const page = await api.events(runId, since, target)
    events.push(...page.events)
    if (page.next_seq === null) return events
    since = page.next_seq
  }
}

/**
 * The experiment dashboard: pick a target, a task, start or follow a run, read progress and
 * the candidate scatter, and open any candidate down to its diff, config, log and artifacts.
 */
export function ExperimentsPage({ api, t, targets, settings, report, openTab, focus }: PageProps & { focus: { ref: RunRef; token: number } | null }): ReactElement {
  const pollMs = settings?.pollMs ?? DEFAULT_POLL_MS
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [runs, setRuns] = useState<RunEntry[]>([])
  // The execution target new runs go to (and where the task list is read from).
  const [targetName, setTargetName] = useState<string | null>(() => globalThis.localStorage?.getItem(LAST_TARGET_KEY) || null)
  // The last selection, if any: an empty value means "none" (it is what clearing the select stores).
  const [runId, setRunId] = useState<string | null>(() => globalThis.localStorage?.getItem(LAST_RUN_KEY) || null)
  const [runTarget, setRunTarget] = useState<string | undefined>(undefined)
  const [events, setEvents] = useState<EraEvent[]>([])
  const [run, setRun] = useState<RunSummary | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [metric, setMetric] = useState<string | null>(null)
  const [taskId, setTaskId] = useState('')
  const [iterations, setIterations] = useState('')
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<CandidateDetail | null>(null)
  // Bumped by "resync" so the selected run's whole log is read again.
  const [resyncToken, setResyncToken] = useState(0)
  const [detailError, setDetailError] = useState<string | null>(null)

  // Requests of a superseded run selection are dropped through this generation counter.
  const selection = useRef(0)

  const selectedTarget = useMemo(
    () => targets.find((target) => target.name === targetName) ?? targets[0] ?? null,
    [targets, targetName],
  )
  const gpu = useMemo(() => gpuSummary(selectedTarget?.health?.gpus ?? []), [selectedTarget?.health?.gpus])

  // The targets come in a fresh array on every status poll of the shell; reading them through
  // a ref keeps `refreshLists` stable, so the load effect below runs on selection changes only.
  const targetsRef = useRef(targets)
  targetsRef.current = targets

  const refreshLists = useCallback(
    async (target: string | undefined) => {
      try {
        const current = targetsRef.current
        const runLists = await Promise.all(
          current.map(async (item) => {
            try {
              const list = await api.listRuns(item.name)
              return list.map((entry) => ({ ...entry, target: item.name }))
            } catch {
              return [] as RunEntry[] // an offline target contributes no runs, not an error banner
            }
          }),
        )
        setRuns(runLists.flat())
        if (target === undefined || !current.some((item) => item.name === target)) {
          setTasks([])
          return [] as RunEntry[]
        }
        const taskList = await api.listTasks(target)
        setTasks(taskList)
        // An archived task starts no new run; it stays in the list only to label its old runs.
        setTaskId((current) => current || taskList.find((task) => task.ready && task.archived !== true)?.id || '')
        return runLists.flat()
      } catch (error) {
        report(error)
        return [] as RunEntry[]
      }
    },
    [api, report],
  )

  // The first target is selected until the user picks one; a saved choice that no longer
  // exists (the server was removed) falls back to the first one too.
  useEffect(() => {
    if (targets.length === 0) return
    const first = targets[0]?.name ?? null
    setTargetName((current) => (current !== null && targets.some((target) => target.name === current) ? current : first))
  }, [targets])

  // When the target is known and valid, load its task list and merge every target's runs.
  useEffect(() => {
    if (targetName === null) return
    globalThis.localStorage?.setItem(LAST_TARGET_KEY, targetName)
    void refreshLists(targetName)
  }, [refreshLists, targetName])

  // Another page asked for a run to be opened (a baseline validation started under "Tasks").
  useEffect(() => {
    if (focus === null) return
    if (focus.ref.target !== undefined) setTargetName(focus.ref.target)
    setRunTarget(focus.ref.target)
    setRunId(focus.ref.runId)
  }, [focus])

  // A (re)selection of the run reloads its whole log so the view is the log, not a guess.
  useEffect(() => {
    selection.current += 1
    const mine = selection.current
    setEvents([])
    setSelectedId(null)
    setMetric(null)
    setDetail(null)
    setDetailError(null)
    globalThis.localStorage?.setItem(LAST_RUN_KEY, runId ?? '')
    if (runId === null) {
      setRun(null)
      return
    }
    void (async () => {
      try {
        const [summary, log] = await Promise.all([api.getRun(runId, runTarget), readAllEvents(api, runId, runTarget)])
        if (selection.current !== mine) return
        setRun(summary)
        setEvents(log)
        setSelectedId(summary.best?.candidate_id ?? log.find((e) => e.type === 'candidate.evaluated')?.data.candidate_id ?? null)
      } catch (error) {
        if (selection.current !== mine) return
        report(error)
        setRun(null)
      }
    })()
  }, [api, runId, runTarget, resyncToken, report])

  const view: RunView = useMemo(() => foldEvents(emptyView(), events), [events])

  const task = useMemo(() => tasks.find((item) => item.id === (run?.task_id ?? taskId)) ?? null, [tasks, run?.task_id, taskId])
  const startable = useMemo(() => tasks.filter((item) => item.archived !== true), [tasks])

  const plottedMetric = metric ?? task?.primary_metric ?? 'value'
  const points = useMemo(() => toPoints(view, plottedMetric), [view, plottedMetric])
  const metricChoices = useMemo(() => {
    const names = new Set<string>()
    if (task?.primary_metric) names.add(task.primary_metric)
    for (const row of view.rows) for (const name of Object.keys(row.metrics)) names.add(name)
    if (view.baseline) for (const name of Object.keys(view.baseline.metrics)) names.add(name)
    return [...names]
  }, [task, view])

  // Polling while the tab is visible: the selected run and its new events (D5, low frequency).
  useEffect(() => {
    if (runId === null) return
    let tick = 0
    let inFlight = false
    const controller = new AbortController()
    const timer = setInterval(() => {
      if (globalThis.document?.hidden) return
      if (inFlight) return
      inFlight = true
      tick += 1
      void (async () => {
        try {
          const lastSeq = events.at(-1)?.seq ?? 0
          const [summary, page] = await Promise.all([
            api.getRun(runId, runTarget, controller.signal),
            api.events(runId, lastSeq, runTarget, controller.signal),
          ])
          setRun(summary)
          if (page.events.length) setEvents((previous) => [...previous, ...page.events])
          setRuns((previous) => previous.map((entry) => (entry.run_id === summary.run_id ? { ...summary, target: entry.target } : entry)))
        } catch (error) {
          if (!(error instanceof DOMException && error.name === 'AbortError')) report(error)
        } finally {
          inFlight = false
        }
      })()
      if (tick % LIST_EVERY_N_POLLS === 0) void refreshLists(targetName ?? undefined)
    }, pollMs)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [api, events.length, pollMs, refreshLists, report, runId, runTarget, targetName])

  // The detail of the selected candidate, re-read whenever its record can have changed.
  const selectedRow = selectedId ? rowById(view, selectedId) : undefined
  const selectedStateKey = selectedRow ? `${selectedRow.state}:${selectedRow.epoch ?? ''}:${selectedRow.value ?? ''}` : ''
  useEffect(() => {
    if (runId === null || selectedId === null) {
      setDetail(null)
      return
    }
    const controller = new AbortController()
    setDetailError(null)
    void api
      .candidate(runId, selectedId, runTarget, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setDetail(result)
      })
      .catch((error) => {
        // Superseded by a newer selection or a newer record: its failure is not worth showing.
        if (controller.signal.aborted) return
        if (!(error instanceof DOMException && error.name === 'AbortError')) setDetailError(describeError(error))
      })
    return () => controller.abort()
  }, [api, runId, runTarget, selectedId, selectedStateKey, events.length])

  // A run that just produced its first evaluated candidate: open the leader so the panel is never empty for long.
  useEffect(() => {
    if (selectedId !== null || runId === null) return
    const leader = run?.best?.candidate_id ?? view.rows.find((row) => row.state === 'completed')?.candidateId ?? null
    if (leader) setSelectedId(leader)
  }, [run?.best?.candidate_id, runId, selectedId, view.rows])

  const startRun = async () => {
    if (!taskId || selectedTarget === null) return
    setBusy(true)
    try {
      const body: CreateRunRequest = { task_id: taskId }
      const parsed = Number.parseInt(iterations, 10)
      if (Number.isFinite(parsed) && parsed > 0) body.iterations = parsed
      const created = await api.createRun(body, selectedTarget.name)
      setRunTarget(selectedTarget.name)
      setRunId(created.run_id)
      await refreshLists(selectedTarget.name)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  const stopRun = async () => {
    if (runId === null) return
    if (!globalThis.confirm(t('confirmStop'))) return
    try {
      const result = await api.stopRun(runId, runTarget)
      if (!result.accepted) report(new Error(t(`state_${result.state}` as EraLocaleKey)))
    } catch (error) {
      report(error)
    }
  }

  /** Lists plus the selected run's whole log: what to press after an interruption. */
  const resync = async () => {
    await refreshLists(selectedTarget?.name)
    setResyncToken((token) => token + 1)
  }

  const selectRun = (id: string, target: string | undefined) => {
    setRunTarget(target)
    setRunId(id === '' ? null : id)
  }

  const running = run?.state === 'running' || run?.state === 'queued'
  const targetOnline = selectedTarget?.online === true

  // The record of another candidate is never shown under the current selection.
  const shownDetail = detail && detail.candidate_id === selectedId ? detail : null
  const parentRow = selectedId ? rowById(view, selectedId)?.parentId : undefined
  const parentMetrics = parentRow ? (rowById(view, parentRow)?.metrics ?? null) : null

  if (targets.length === 0) {
    return (
      <div className={`${styles.detailEmpty} ${styles.muted}`} data-testid="era-no-targets">
        <p>{t('noTargets')}</p>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => openTab('servers')}>
          {t('addServer')}
        </button>
      </div>
    )
  }

  return (
    <>
      <div className={styles.toolbar}>
        <Field label={t('target')}>
          <select value={selectedTarget?.name ?? ''} onChange={(event) => setTargetName(event.target.value)} disabled={busy || running}>
            {targets.map((target) => (
              <option key={target.name} value={target.name}>
                {target.name}
                {target.online ? '' : ` (${t('targetOffline')})`}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('task')}>
          <select value={taskId} onChange={(event) => setTaskId(event.target.value)} disabled={busy || running}>
            {startable.length === 0 && <option value="">{t('noTasks')}</option>}
            {startable.map((item) => (
              <option key={item.id} value={item.id} disabled={!item.ready} title={item.blockers.join('\n')}>
                {item.title}
                {item.ready ? '' : ` (${t('taskNotReady')})`}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('iterations')}>
          <input
            type="number"
            min={1}
            max={999}
            value={iterations}
            placeholder={String(task?.default_iterations ?? '')}
            onChange={(event) => setIterations(event.target.value)}
            disabled={busy || running}
          />
        </Field>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={() => void startRun()}
          disabled={busy || running || !targetOnline || !task?.ready}
          title={task && !task.ready ? task.blockers.join('\n') : undefined}
        >
          {t('start')}
        </button>
        <button type="button" className={`${styles.button} ${styles.buttonDanger}`} onClick={() => void stopRun()} disabled={busy || !running}>
          {t('stop')}
        </button>
        <Field label={t('run')} grow>
          <select
            value={runId ?? ''}
            onChange={(event) => {
              const option = event.target.selectedOptions[0]
              selectRun(event.target.value, option?.getAttribute('data-target') ?? undefined)
            }}
            disabled={busy}
          >
            <option value="">{runs.length === 0 ? t('emptyRuns') : `— ${t('pickRun')} —`}</option>
            {runs.map((item) => (
              <option key={`${item.target}:${item.run_id}`} value={item.run_id} data-target={item.target}>
                {item.target} · {item.run_id} · {t(`state_${item.state}` as EraLocaleKey)} · {item.iterations.completed}/{item.iterations.total}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className={styles.button} onClick={() => void resync()}>
          {t('retry')}
        </button>
      </div>

      {/* What the selected server is doing right now; a server without GPUs shows its queue only. */}
      <div className={`${styles.muted} ${styles.statusLine}`}>
        <span>
          {t('load')}: {t('queueSummary', { active: selectedTarget?.health?.active_runs ?? '–', queued: selectedTarget?.health?.queued_runs ?? '–' })}
        </span>
        <span>{gpu ? t('gpuSummary', { names: gpu.names, used: gpu.usedGb, total: gpu.totalGb, util: gpu.util }) : selectedTarget?.health ? t('noGpu') : ''}</span>
        {selectedTarget?.detail && <span className={styles.errorText}>{selectedTarget.detail}</span>}
      </div>

      {runId !== null && run === null && <div className={styles.muted}>{t('loading')}</div>}
      {runId === null && <div className={`${styles.detailEmpty} ${styles.muted}`}>{t('noRun')}</div>}

      {run !== null && (
        <>
          <Kpis run={run} view={view} direction={task?.direction ?? 'max'} t={t} />

          <div className={styles.body}>
            <div className={styles.main}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h3>{t('scatter')}</h3>
                  {metricChoices.length > 1 && (
                    <label className={styles.inline}>
                      <span>{t('plottedMetric')}</span>
                      <select value={plottedMetric} onChange={(event) => setMetric(event.target.value)}>
                        {metricChoices.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <Scatter
                  points={points}
                  metricLabel={plottedMetric === task?.primary_metric ? `${task?.primary_label ?? plottedMetric}${task?.unit ? ` (${task.unit})` : ''}` : plottedMetric}
                  direction={task?.direction ?? 'max'}
                  totalRounds={run.iterations.total}
                  baselineValue={run.baseline_value}
                  taskBaseline={task?.baseline}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  t={t}
                />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h3>{t('progress')}</h3>
                  <span className={styles.muted}>
                    {run.iterations.completed}/{run.iterations.total} · {t(`state_${run.state}` as EraLocaleKey)}
                    {run.error ? ` · ${run.error}` : ''}
                  </span>
                </div>
                <ProgressList rows={view.rows} baseline={view.baseline} metric={plottedMetric} selectedId={selectedId} onSelect={setSelectedId} t={t} />
              </section>
            </div>

            <aside className={styles.side}>
              <section className={styles.card}>
                <h3>{t('detail')}</h3>
                <CandidatePanel
                  detail={shownDetail}
                  loading={selectedId !== null && shownDetail === null && detailError === null}
                  error={detailError}
                  parentMetrics={parentMetrics}
                  baselineMetrics={view.baseline?.metrics ?? null}
                  loadFile={(path) => api.file(run.run_id, path, runTarget)}
                  onSelect={setSelectedId}
                  t={t}
                />
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  )
}
