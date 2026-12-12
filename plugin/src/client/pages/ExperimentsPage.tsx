import type { ReactElement } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  CandidateDetail,
  CreateRunRequest,
  EntrySummary,
  EraEvent,
  RunSummary,
  TaskSummary,
  UpstreamRunDetail,
} from '../../wire.ts'
import type { EraLocaleKey } from '../locales.ts'
import { describeError } from '../api.ts'
import { emptyView, foldEvents, rowById, type RunView } from '../../viewmodel.ts'
import { CandidatePanel } from '../components/CandidatePanel.tsx'
import { EntryStartForm } from '../components/EntryStartForm.tsx'
import { Field } from '../components/Field.tsx'
import { Kpis } from '../components/Kpis.tsx'
import { ProgressList } from '../components/ProgressList.tsx'
import { Scatter, toPoints } from '../components/Scatter.tsx'
import { UpstreamRunView } from '../components/UpstreamRunView.tsx'
import { entryStartBody, formProblems, newRequestId, startEntrySurely, type EntryFormValues } from '../entryform.ts'
import { fmtRounds, gpuSummary } from '../format.ts'
import { isUpstream } from '../upstream.ts'
import type { PageProps, RunRef } from '../EraPanel.tsx'
import styles from '../EraPanel.module.css'

const LAST_RUN_KEY = 'dsh-era:last-run'
const LAST_TARGET_KEY = 'dsh-era:last-target'
const DEFAULT_POLL_MS = 3000
/** The runs list is refreshed every Nth poll (each poll already refreshes the selected run). */
const LIST_EVERY_N_POLLS = 6

/** One run plus the target it lives on (the runs of all targets merge into one list). */
type RunEntry = RunSummary & { target: string }

/** What to start: an original entry (`entry:<id>`) or a task of the plugin's own (`task:<id>`). */
const ofEntry = (entry: EntrySummary): string => `entry:${entry.entry_id}`
const ofTask = (task: TaskSummary): string => `task:${task.id}`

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
 * The experiment dashboard: pick a target and an entry (or a task of the plugin's own), start
 * or follow a run. A run of an original entry is shown as the entry left it; a plugin run gets
 * its progress, the candidate scatter, and any candidate down to its diff, config, log and
 * artifacts.
 */
export function ExperimentsPage({ api, t, targets, settings, report, notice, openTab, focus }: PageProps & { focus: { ref: RunRef; token: number } | null }): ReactElement {
  const pollMs = settings?.pollMs ?? DEFAULT_POLL_MS
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [entries, setEntries] = useState<EntrySummary[]>([])
  // Why the entries of the selected target could not be read (a service too old to have them).
  const [entriesProblem, setEntriesProblem] = useState<string | null>(null)
  const [runs, setRuns] = useState<RunEntry[]>([])
  // The execution target new runs go to (and where the task list is read from).
  const [targetName, setTargetName] = useState<string | null>(() => globalThis.localStorage?.getItem(LAST_TARGET_KEY) || null)
  // The last selection, if any: an empty value means "none" (it is what clearing the select stores).
  const [runId, setRunId] = useState<string | null>(() => globalThis.localStorage?.getItem(LAST_RUN_KEY) || null)
  const [runTarget, setRunTarget] = useState<string | undefined>(undefined)
  const [events, setEvents] = useState<EraEvent[]>([])
  const [run, setRun] = useState<RunSummary | null>(null)
  const [upstream, setUpstream] = useState<UpstreamRunDetail | null>(null)
  const [upstreamError, setUpstreamError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [metric, setMetric] = useState<string | null>(null)
  const [choice, setChoice] = useState('')
  const [form, setForm] = useState<EntryFormValues>({})
  const [label, setLabel] = useState('')
  const [iterations, setIterations] = useState('')
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<CandidateDetail | null>(null)
  // Bumped by "resync" so the selected run's whole log is read again.
  const [resyncToken, setResyncToken] = useState(0)
  const [detailError, setDetailError] = useState<string | null>(null)

  // Requests of a superseded run selection are dropped through this generation counter.
  const selection = useRef(0)
  // Two clicks before the page turns busy start one run, not two.
  const starting = useRef(false)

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
          setEntries([])
          return [] as RunEntry[]
        }
        const [taskList, entryList] = await Promise.all([
          api.listTasks(target),
          api.listEntries(target).catch((error: unknown) => {
            // A service that predates original entries says so through the host (the host asks
            // it what it can do first). Its tasks still run the way they always did.
            setEntriesProblem(describeError(error))
            return null
          }),
        ])
        setTasks(taskList)
        if (entryList === null) {
          setEntries([])
        } else {
          setEntries(entryList)
          setEntriesProblem(null)
        }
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

  // When the target is known and valid, load its entries and tasks and merge every target's runs.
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
    setUpstream(null)
    setUpstreamError(null)
    globalThis.localStorage?.setItem(LAST_RUN_KEY, runId ?? '')
    if (runId === null) {
      setRun(null)
      return
    }
    void (async () => {
      try {
        const summary = await api.getRun(runId, runTarget)
        if (selection.current !== mine) return
        if (isUpstream(summary)) {
          // An original run has no event log of the plugin's: what it is, is in its own record.
          setRun(summary)
          try {
            const own = await api.upstreamRun(runId, runTarget)
            if (selection.current === mine) setUpstream(own)
          } catch (error) {
            if (selection.current === mine) setUpstreamError(describeError(error))
          }
          return
        }
        const log = await readAllEvents(api, runId, runTarget)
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

  const chosenEntry = useMemo(() => entries.find((item) => ofEntry(item) === choice) ?? null, [entries, choice])
  const chosenTaskId = choice.startsWith('task:') ? choice.slice('task:'.length) : ''
  // The task of the start form, or the one a plugin run belongs to (an original run names an entry instead).
  const task = useMemo(() => tasks.find((item) => item.id === (run === null || isUpstream(run) ? chosenTaskId : run.task_id)) ?? null, [tasks, run, chosenTaskId])
  const startable = useMemo(() => tasks.filter((item) => item.archived !== true), [tasks])
  const entryProblems = useMemo(() => (chosenEntry ? formProblems(chosenEntry, form) : []), [chosenEntry, form])

  // A new experiment starts from an original entry: the first one that can start here. A machine
  // without any (or with a service too old for them) starts from a task of the plugin's own.
  // What the user picked stays picked as long as it is still listed.
  useEffect(() => {
    setChoice((current) => {
      if (entries.some((item) => ofEntry(item) === current) || tasks.some((item) => ofTask(item) === current)) return current
      const ready = entries.find((item) => item.launchable && item.ready) ?? entries.find((item) => item.launchable)
      if (ready) return ofEntry(ready)
      const first = tasks.find((item) => item.ready && item.archived !== true)
      return first ? ofTask(first) : ''
    })
  }, [entries, tasks])

  const plottedMetric = metric ?? task?.primary_metric ?? 'value'
  const points = useMemo(() => toPoints(view, plottedMetric), [view, plottedMetric])
  const metricChoices = useMemo(() => {
    const names = new Set<string>()
    if (task?.primary_metric) names.add(task.primary_metric)
    for (const row of view.rows) for (const name of Object.keys(row.metrics)) names.add(name)
    if (view.baseline) for (const name of Object.keys(view.baseline.metrics)) names.add(name)
    return [...names]
  }, [task, view])

  // Polling while the tab is visible: the selected run, and its new events (a plugin run) or
  // its own record (an original run). D5, low frequency.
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
          const own = isUpstream(run)
          const [summary, page, record] = await Promise.all([
            api.getRun(runId, runTarget, controller.signal),
            own ? Promise.resolve(null) : api.events(runId, lastSeq, runTarget, controller.signal),
            own ? api.upstreamRun(runId, runTarget, controller.signal) : Promise.resolve(null),
          ])
          setRun(summary)
          if (page?.events.length) setEvents((previous) => [...previous, ...page.events])
          if (record !== null) setUpstream(record)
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
  }, [api, events.length, pollMs, refreshLists, report, run?.source, runId, runTarget, targetName])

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
    if (selectedTarget === null || starting.current) return
    starting.current = true
    setBusy(true)
    try {
      if (chosenEntry !== null) {
        // Only what the entry declares goes out, under a request id of this one click: a send
        // that has to be repeated (the answer was lost) is the same run, never a second one.
        const body = entryStartBody(chosenEntry, form, { label, requestId: newRequestId() })
        const created = await startEntrySurely((toSend) => api.startEntry(chosenEntry.entry_id, toSend, selectedTarget.name), body)
        setForm({})
        setLabel('')
        setRunTarget(selectedTarget.name)
        setRunId(created.run_id)
      } else {
        if (!chosenTaskId) return
        const body: CreateRunRequest = { task_id: chosenTaskId }
        const parsed = Number.parseInt(iterations, 10)
        if (Number.isFinite(parsed) && parsed > 0) body.iterations = parsed
        const created = await api.createRun(body, selectedTarget.name)
        setRunTarget(selectedTarget.name)
        setRunId(created.run_id)
      }
      await refreshLists(selectedTarget.name)
    } catch (error) {
      report(error)
    } finally {
      starting.current = false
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
  const startBlocked = busy || running || !targetOnline || (chosenEntry ? !chosenEntry.ready || entryProblems.length > 0 : !task?.ready)
  const startTitle = chosenEntry
    ? [...chosenEntry.blockers, ...entryProblems.map((problem) => `${problem.id}: ${t(`f_${problem.code}` as EraLocaleKey, { min: problem.min, max: problem.max })}`)].join('\n')
    : task && !task.ready
      ? task.blockers.join('\n')
      : undefined

  /** What the run menu says of a run: an original run names its entry; a plugin run, its rounds. */
  const runLabel = (item: RunEntry): string => (isUpstream(item) ? `${t('originUpstream')} ${item.entry_id ?? ''}`.trim() : fmtRounds(item, t('notProvided')))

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
        <Field label={t('entry')}>
          <select
            value={choice}
            onChange={(event) => {
              setChoice(event.target.value)
              setForm({})
            }}
            disabled={busy || running}
          >
            {entries.length === 0 && startable.length === 0 && <option value="">{t('noEntries')}</option>}
            {entries.length > 0 && (
              <optgroup label={t('entries')}>
                {/* One that cannot start from here stays selectable, to say why. */}
                {entries.map((item) => (
                  <option key={item.entry_id} value={ofEntry(item)} disabled={!item.launchable} title={item.blockers.join('\n') || item.summary}>
                    {item.title}
                    {item.ready ? '' : ` (${t('taskNotReady')})`}
                  </option>
                ))}
              </optgroup>
            )}
            {startable.length > 0 && (
              <optgroup label={t('legacyTasks')}>
                {startable.map((item) => (
                  <option key={item.id} value={ofTask(item)} disabled={!item.ready} title={item.blockers.join('\n')}>
                    {item.title}
                    {item.ready ? '' : ` (${t('taskNotReady')})`}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        {chosenEntry === null && (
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
        )}
        {chosenEntry !== null && (
          <Field label={t('label')}>
            <input value={label} maxLength={200} onChange={(event) => setLabel(event.target.value)} disabled={busy || running} />
          </Field>
        )}
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          data-testid="era-start"
          onClick={() => void startRun()}
          disabled={startBlocked}
          title={startTitle}
        >
          {busy ? t('starting') : t('start')}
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
                {item.target} · {item.run_id} · {t(`state_${item.state}` as EraLocaleKey)} · {runLabel(item)}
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
      {entriesProblem && entries.length === 0 && <div className={`${styles.banner} ${styles.bannerWarn}`}>{entriesProblem}</div>}

      {/* The entry that is about to start: what it needs here and the inputs it takes, nothing else. */}
      {chosenEntry !== null && (
        <section className={styles.card}>
          <EntryStartForm
            entry={chosenEntry}
            values={form}
            problems={entryProblems}
            onChange={(id, value) => setForm((previous) => ({ ...previous, [id]: value }))}
            target={selectedTarget ? { name: selectedTarget.name } : undefined}
            t={t}
          />
        </section>
      )}

      {runId !== null && run === null && <div className={styles.muted}>{t('loading')}</div>}
      {runId === null && <div className={`${styles.detailEmpty} ${styles.muted}`}>{t('noRun')}</div>}

      {run !== null && isUpstream(run) && (
        <section className={styles.card}>
          <UpstreamRunView
            run={run}
            detail={upstream}
            loading={upstream === null && upstreamError === null}
            error={upstreamError}
            entry={entries.find((item) => item.entry_id === run.entry_id) ?? null}
            loadFile={(path, maxBytes) => api.file(run.run_id, path, runTarget, undefined, maxBytes)}
            notice={notice}
            t={t}
          />
        </section>
      )}

      {run !== null && !isUpstream(run) && (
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
                  totalRounds={run.iterations?.total ?? 0}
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
                    {fmtRounds(run, t('notProvided'))} · {t(`state_${run.state}` as EraLocaleKey)}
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
