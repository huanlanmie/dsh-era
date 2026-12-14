import type { ReactElement } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EraApi } from '../api.ts'
import { saveStream } from '../filesave.ts'
import { SAMPLE_ENTRY, sampleFile } from '../sample.ts'
import { useStore } from '../hooks.ts'
import type { PanelState } from '../memory.ts'
import { selfTestState } from '../onboarding.ts'
import { filterRuns, moreOf, unreachable, type ListedRun } from '../runlist.ts'
import { phaseOf } from '../runstate.ts'
import type { Submit } from '../runstore.ts'
import type { PageProps } from '../shell.ts'
import { downloadName, isUpstream } from '../upstream.ts'
import { RunDetail } from '../components/RunDetail.tsx'
import { RunList } from '../components/RunList.tsx'
import { StateBadge } from '../components/StateBadge.tsx'
import { Welcome } from '../components/Welcome.tsx'
import { NewExperimentPage } from './NewExperimentPage.tsx'
import styles from '../EraPanel.module.css'

/** A browser that lets a page ask where a file goes (the File System Access API — not in every browser, so not in the DOM types). */
interface WithFilePicker {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<WritableStream>
}

/**
 * Brings a file of a run back whole as a stream, whatever its size. Where it goes is asked
 * first, while the click that asked for it still counts; a browser without that dialog gets the
 * file offered once it is all there. A user who changes their mind in the dialog fetches nothing.
 */
async function saveWholeFile(api: EraApi, runId: string, path: string, target: string): Promise<void> {
  const scope = globalThis.window as WithFilePicker | undefined
  const picker = typeof scope?.showSaveFilePicker === 'function' ? scope.showSaveFilePicker.bind(scope) : null
  await saveStream(
    downloadName(path),
    () => api.streamFile(runId, path, target),
    picker === null
      ? null
      : async (suggested) => {
          try {
            return await picker({ suggestedName: suggested })
          } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') return null
            throw error
          }
        },
  )
}

/** `now`, refreshed while `active`, for something that is waited on. */
function useNow(active: boolean, everyMs = 5_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [active, everyMs])
  return now
}

/** A start that was sent: what was sent, and — once its answer was lost — how it is asked about. */
function Submitting({ submit, onConfirm, onAbandon, t }: { submit: Submit; onConfirm: () => void; onAbandon: () => void; t: PageProps['t'] }): ReactElement {
  const entries = Object.entries(submit.inputs ?? {})
  return (
    <section className={styles.runDetail} data-testid="era-submitting" aria-live="polite">
      <header className={styles.detailHead}>
        <div className={styles.tiny}>
          <h1 className={styles.detailTitle}>{submit.entryTitle}</h1>
          <div className={styles.muted}>{submit.target}</div>
        </div>
        <StateBadge phase="running" t={t} />
      </header>
      {submit.unconfirmed ? (
        <div className={`${styles.msg} ${styles.tiny}`} role="status">
          <strong>{t('submitUnconfirmed')}</strong>
          <p className={styles.hint}>{t('submitUnconfirmedText', { name: submit.target })}</p>
          <div className={styles.row}>
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onConfirm} data-testid="era-confirm-submit">
              {t('askAgainSameRequest')}
            </button>
            <button type="button" className={styles.button} onClick={onAbandon}>
              {t('giveUpAndRefresh')}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.tiny} role="status">
          <div className={styles.row}>
            <span className={styles.spinner} aria-hidden="true" />
            <strong>{t('submitting')}</strong>
          </div>
          <p className={styles.hint}>{submit.attempts > 1 ? t('submittingAgain', { n: submit.attempts }) : t('submittingText', { name: submit.target })}</p>
        </div>
      )}
      <details className={styles.details}>
        <summary>{t('viewSubmission')}</summary>
        <dl className={styles.kv}>
          {submit.label !== '' && (
            <div>
              <dt>{t('experimentName')}</dt>
              <dd>{submit.label}</dd>
            </div>
          )}
          {entries.map(([id, value]) => (
            <div key={id}>
              <dt>{id}</dt>
              <dd className={styles.mono}>{typeof value === 'string' ? (value.length > 120 ? `${value.slice(0, 120)}…` : value) : String(value)}</dd>
            </div>
          ))}
          {submit.requestId !== '' && (
            <div>
              <dt>{t('requestId')}</dt>
              <dd className={styles.mono}>{submit.requestId}</dd>
            </div>
          )}
        </dl>
      </details>
    </section>
  )
}

/**
 * The "实验" place: the new-experiment page while one is being prepared, else the desk. Which
 * of the two is chosen here, before any other hook runs: opening or closing the page must not
 * change how many hooks a component calls (React stops rendering the whole slot on that).
 */
export function ExperimentsPage(props: PageProps): ReactElement {
  const panel = useStore(props.memory)
  return panel.compose !== null ? <NewExperimentPage {...props} /> : <ExperimentDesk {...props} panel={panel} />
}

/**
 * The runs of every machine beside the one being looked at. The first time this is anything to a
 * user, it offers one action (run the official self-test). What is looked at and where a new
 * experiment would run are two things: stopping, opening and downloading always name the machine
 * the run lives on.
 */
function ExperimentDesk(props: PageProps & { panel: PanelState }): ReactElement {
  const { t, targets, settings, memory, runs: store, openTab, reload, api, notice, panel } = props
  const snapshot = useStore(store)

  // What a machine's projects are changes when it connects, or once its source tree is verified.
  const signature = targets.map((target) => `${target.name}:${target.online}:${target.health?.upstream?.state ?? ''}`).join('|')
  const seen = useRef<string | null>(null)
  useEffect(() => {
    const changed = seen.current !== null && seen.current !== signature
    seen.current = signature
    if (changed) for (const target of targets) if (target.online) void store.ensureCatalog(target.name, true)
  }, [signature, store, targets])

  // Someone who already has runs is shown them, not the guide.
  const { onboarding } = panel
  const { historyLoaded } = snapshot
  const hasRuns = snapshot.runs.length > 0
  useEffect(() => {
    if (onboarding === null && historyLoaded && hasRuns) memory.finishOnboarding(true)
  }, [onboarding, historyLoaded, hasRuns, memory])

  const namesOf = useCallback((run: ListedRun) => store.namesOf(run), [store])
  const shown = useMemo(() => filterRuns(snapshot.runs, panel.filter, namesOf), [snapshot.runs, panel.filter, namesOf])
  const selected = snapshot.selected
  const detailPane = useRef<HTMLDivElement>(null)
  useEffect(() => {
    detailPane.current?.scrollTo({ top: 0 })
  }, [selected?.target, selected?.runId, snapshot.detail?.sample])
  const among = (runs: ListedRun[]): boolean => selected !== null && runs.some((run) => run.target === selected.target && run.run_id === selected.runId)
  const selectedHidden = among(snapshot.runs) && !among(shown)

  const open = (run: ListedRun): void => {
    store.select(run.target, run.run_id)
    memory.showPane('detail')
  }
  const look = (run: ListedRun): void => store.select(run.target, run.run_id)

  const reconnect = (): void => {
    void store.resync()
    void reload()
  }

  // ---- first time: one thing to do --------------------------------------------------------------------
  const anyOnline = targets.some((target) => target.online)
  const selfTestMachine = targets.find((target) => target.kind === 'local') ?? targets.find((target) => target.name === settings?.defaultTarget) ?? targets.find((target) => target.online) ?? targets[0] ?? null
  const waiting = useRef<{ name: string; since: number } | null>(null)
  const now = useNow(selfTestMachine !== null && !selfTestMachine.online && selfTestMachine.detail === null)
  if (selfTestMachine === null || selfTestMachine.online || selfTestMachine.detail !== null) waiting.current = null
  else if (waiting.current === null || waiting.current.name !== selfTestMachine.name) waiting.current = { name: selfTestMachine.name, since: now }

  // (Someone who asked for the sample result asked to see it: the guide waits until they leave it.)
  if (onboarding === null && historyLoaded && !hasRuns && anyOnline && selfTestMachine !== null && snapshot.detail?.sample !== true) {
    const state = selfTestState({ machine: selfTestMachine, catalog: store.catalogOf(selfTestMachine.name), waitedMs: now - (waiting.current?.since ?? now) })
    const start = (): void => {
      void store.startSelfTest(selfTestMachine.name).then((created) => {
        if (created === null) return
        memory.finishOnboarding(true)
        memory.showPane('detail')
      })
    }
    return (
      <Welcome
        state={state}
        machine={selfTestMachine}
        launcher={settings?.targets.find((target) => target.name === selfTestMachine.name)?.pythonBin ?? ''}
        checkedAt={snapshot.statusAt}
        busy={snapshot.submitting !== null}
        onStart={start}
        onProjects={() => {
          memory.showPane('list')
          openTab('projects')
        }}
        onServers={(kind) => memory.addMachine(kind)}
        onRecheck={() => {
          void store.ensureCatalog(selfTestMachine.name, true)
          void reload()
        }}
        t={t}
      />
    )
  }

  // ---- the runs, beside the one being looked at --------------------------------------------------------
  if (targets.length === 0) {
    return (
      <div className={`${styles.detailEmpty} ${styles.muted}`} data-testid="era-no-targets">
        <p>{t('noTargets')}</p>
        <div className={styles.row}>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => memory.addMachine('local')} data-testid="era-setup-local">
            {t('setUpLocal')}
          </button>
          <button type="button" className={styles.button} onClick={() => memory.addMachine('ssh')}>
            {t('connectServer')}
          </button>
        </div>
      </div>
    )
  }

  const detail = snapshot.detail
  const machine = detail === null ? undefined : targets.find((target) => target.name === detail.target)
  // The sample result is on no machine: nothing has to be reached for it.
  const reachable = detail?.sample === true || (machine?.online === true && detail?.lost !== true)
  const phase = phaseOf({
    run: detail?.run ?? null,
    upstream: detail?.upstream ?? null,
    reachable,
    stopRequested: detail === null ? false : store.isStopRequested(detail.target, detail.runId),
    notFound: detail?.notFound ?? false,
  })
  const own = detail?.run !== null && detail?.run !== undefined && isUpstream(detail.run)

  // Whether the machine's service streams a file whole: the sample is on no machine, and nothing of it is taken away.
  const streams = detail !== null && detail.sample !== true && own && machine?.health?.capabilities?.includes('file-stream') === true
  const saveWhole = streams && detail.run !== null ? (path: string): Promise<void> => saveWholeFile(api, detail.runId, path, detail.target) : null

  const pane = ((): ReactElement => {
    if (snapshot.submitting !== null && (detail === null || detail.run === null)) {
      return (
        <Submitting
          submit={snapshot.submitting}
          onConfirm={() => void store.confirmSubmit()}
          onAbandon={() => void store.abandonSubmit()}
          t={t}
        />
      )
    }
    if (detail !== null) {
      return (
        <RunDetail
          detail={detail}
          phase={phase}
          entry={detail.sample ? SAMPLE_ENTRY : own && detail.run !== null ? (store.entryOf(detail.target, detail.run.entry_id) ?? null) : null}
          entryRead={detail.sample || store.entries(detail.target) !== null}
          task={detail.run !== null && !own ? store.taskOf(detail.target, detail.run.task_id) : undefined}
          names={
            detail.sample
              ? { title: t('sampleTitle'), project: SAMPLE_ENTRY.title, kind: 'official' as const }
              : detail.run === null
                ? { title: '', project: '', kind: 'legacy' as const }
                : namesOf({ ...detail.run, target: detail.target, syncedAt: 0, stale: false })
          }
          machine={machine}
          runs={store}
          memory={memory}
          saveWhole={saveWhole}
          // The sample's files are example data that ships with the plugin (sample.ts), not on any machine.
          loadFile={(path, maxBytes) => {
            if (detail.sample) {
              const file = sampleFile(path)
              return file === null ? Promise.reject(new Error(t('sampleFileNotIncluded'))) : Promise.resolve(file)
            }
            return api.file(detail.runId, path, detail.target, undefined, maxBytes)
          }}
          onBack={() => memory.showPane('list')}
          onProjects={() => {
            memory.showPane('list')
            openTab('projects')
          }}
          onConditions={(entryId) => {
            memory.showPane('list')
            memory.setFocusProject(entryId)
            openTab('projects')
          }}
          onReconnect={reconnect}
          notice={notice}
          t={t}
        />
      )
    }
    if (hasRuns || snapshot.historyLoading) {
      return (
        <div className={`${styles.detailEmpty} ${styles.muted}`} data-testid="era-no-run">
          <p>{snapshot.historyLoading ? t('readingHistory') : t('noRun')}</p>
        </div>
      )
    }
    return (
      <div className={`${styles.detailEmpty} ${styles.tiny}`} data-testid="era-empty-history">
        <p>{t('emptyRuns')}</p>
        <div className={styles.row}>
          {selfTestMachine !== null && (
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              data-testid="era-self-test-again"
              onClick={() => {
                if (selfTestMachine === null) return
                void store.ensureCatalog(selfTestMachine.name, true).then(() => store.startSelfTest(selfTestMachine.name)).then((created) => {
                  if (created !== null) memory.showPane('detail')
                })
              }}
            >
              {selfTestMachine.kind === 'local' ? t('runSelfTestLocal') : t('runSelfTestOn', { name: selfTestMachine.name })}
            </button>
          )}
          <button type="button" className={styles.button} onClick={() => openTab('projects')}>
            {t('chooseProject')}
          </button>
        </div>
      </div>
    )
  })()

  return (
    <div className={`${styles.split} ${panel.pane === 'detail' ? styles.showDetail : styles.showList}`} data-testid="era-desk">
      <RunList
        runs={shown}
        total={snapshot.runs.length}
        selected={selected}
        names={namesOf}
        filter={panel.filter}
        onFilter={(patch) => {
          const next = { ...panel.filter, ...patch }
          memory.setFilter(next)
          store.setFilter(next)
        }}
        onSelect={look}
        onOpen={open}
        machines={targets}
        offline={unreachable(snapshot.runs, targets)}
        selectedHidden={selectedHidden}
        onShowSelected={() => {
          memory.setFilter({ status: 'all', target: 'all', query: '' })
          store.setFilter({ status: 'all', target: 'all', query: '' })
        }}
        loaded={snapshot.historyLoaded}
        more={moreOf(snapshot.more, panel.filter.target)}
        loadingMore={snapshot.loadingMore}
        onLoadMore={() => void store.loadMore()}
        t={t}
      />
      <div ref={detailPane} className={styles.detailPane}>{pane}</div>
    </div>
  )
}
