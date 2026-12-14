import { Icon } from './Icon.tsx'
import { useState, type ReactElement } from 'react'
import type { EntrySummary, FileContent, RunSummary, TargetStatus, TaskSummary } from '../../wire.ts'
import { fmtDurationIn, fmtTime, fmtWhen, secondsBetween } from '../format.ts'
import { copyText, tabListKeys, useStore } from '../hooks.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import type { PanelMemory } from '../memory.ts'
import { afterSelfTest, isSelfTestEntry } from '../onboarding.ts'
import type { RunSource } from '../reuse.ts'
import { isSelfTest, type RunKind } from '../runlist.ts'
import { sampleSource } from '../sample.ts'
import { ofEntry } from '../selection.ts'
import type { RunPhase } from '../runstate.ts'
import type { RunDetail as RunDetailState, RunStore } from '../runstore.ts'
import { ConfirmDialog } from './Dialog.tsx'
import { PluginRunView } from './PluginRunView.tsx'
import { KIND_LABEL } from './RunList.tsx'
import { StateBadge } from './StateBadge.tsx'
import { UpstreamRunView, type DetailTab } from './UpstreamRunView.tsx'
import { isUpstream } from '../upstream.ts'
import styles from '../EraPanel.module.css'

/** What the first tab is called, by how the run is doing. */
const MAIN_TAB: Record<RunPhase, EraLocaleKey> = {
  loading: 'tab_result',
  'not-found': 'tab_result',
  offline: 'tab_result',
  queued: 'tab_waiting',
  stopping: 'tab_progress',
  running: 'tab_progress',
  done: 'tab_result',
  'log-only': 'tab_result',
  failed: 'tab_cause',
  stopped: 'tab_overview',
}

const ACTIVE: ReadonlySet<string> = new Set(['queued', 'running'])

interface Props {
  detail: RunDetailState
  phase: RunPhase
  /** The entry as listed on its machine now; null once it is not listed any more. */
  entry: EntrySummary | null
  /** Whether the machine's entries were read at all (to tell "not listed" from "not read yet"). */
  entryRead: boolean
  task: TaskSummary | undefined
  names: { title: string; project: string; kind: RunKind }
  machine: TargetStatus | undefined
  runs: RunStore
  memory: PanelMemory
  loadFile: (path: string, maxBytes?: number) => Promise<FileContent>
  /** Brings a file back whole as a stream, whatever its size; null where that cannot be done. */
  saveWhole: ((path: string) => Promise<void>) | null
  onBack: () => void
  onProjects: () => void
  /** Open the project's conditions on the projects page. */
  onConditions: (entryId: string) => void
  onReconnect: () => void
  notice: (text: string) => void
  t: Translate
}

/**
 * One run, as its state asks to be seen: the title says what and where, the tabs say result /
 * log / how it was run, and the one action that changes something (stop, or leave the queue)
 * lives here and nowhere else. A run is looked at on the machine it lives on, whatever machine
 * a new experiment would go to.
 */
export function RunDetail(props: Props): ReactElement {
  // The open tab and the open confirmation belong to one run: another run starts on its first screen.
  return <RunDetailOf key={`${props.detail.target}\n${props.detail.runId}`} {...props} />
}

function RunDetailOf({ detail, phase, entry, entryRead, task, names, machine, runs, memory, loadFile, saveWhole, onBack, onProjects, onConditions, onReconnect, notice, t }: Props): ReactElement {
  const [tab, setTab] = useState<DetailTab>('main')
  const [confirm, setConfirm] = useState<'stop' | 'cancel' | null>(null)
  const snapshot = useStore(runs)
  const { followLog } = useStore(memory)

  const run = detail.run
  // The sample result is on no machine: it is called what it is, not by a machine's name.
  const name = detail.sample ? '' : (machine?.name ?? detail.target)
  const units = { h: t('unit_hour'), m: t('unit_min'), s: t('unit_sec') }
  const own = run !== null && isUpstream(run)
  const live = phase === 'queued' || phase === 'running' || phase === 'stopping'
  const copyId = async (): Promise<void> => {
    notice((await copyText(detail.runId)) ? t('copied') : t('copyFailed'))
  }
  /** "用此配置新建": the new-experiment page, filled from this run (reuse.ts says what it may be given). */
  const reuse = (): void => {
    const record = detail.upstream
    if (record === null) return
    const source: RunSource = detail.sample
      ? sampleSource()
      : { title: names.title, target: detail.target, at: record.created_at, sample: false, run: record }
    memory.openCompose({ target: detail.sample ? undefined : detail.target, project: ofEntry({ entry_id: record.entry_id }), fromRun: source })
  }

  // How long it took, or has been going so far.
  const seconds = own
    ? secondsBetween(detail.upstream?.started_at ?? null, detail.upstream?.finished_at ?? (live ? new Date().toISOString() : null))
    : run !== null && ACTIVE.has(run.state)
      ? secondsBetween(run.created_at, new Date().toISOString())
      : secondsBetween(run?.created_at, detail.upstream?.finished_at ?? null)
  const duration = seconds !== null && seconds > 0 ? (seconds < 1 ? `< 1 ${units.s}` : fmtDurationIn(seconds, units)) : ''

  // Once the self-test passed, what to do next depends on what this machine has.
  const next = own && run !== null && isSelfTest(run) && phase === 'log-only' ? afterSelfTest(runs.entries(detail.target)) : null
  const when = fmtWhen(run?.created_at)
  const today = run && new Date(run.created_at).toDateString() === new Date().toDateString()
  const showReuse = own && detail.upstream !== null && tab === 'main' &&
    (phase === 'done' || (phase === 'log-only' && !isSelfTestEntry(detail.upstream)))
  const mainLabel = phase === 'offline' && run !== null ? (run.state === 'queued' ? 'tab_waiting' : ACTIVE.has(run.state) ? 'tab_progress' : MAIN_TAB[phase]) : MAIN_TAB[phase]
  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'main', label: t(mainLabel) },
    { id: 'log', label: t('tab_log') },
    { id: 'info', label: t('tab_info') },
  ]

  const body = ((): ReactElement => {
    if (phase === 'not-found') {
      return (
        <div className={`${styles.detailEmpty} ${styles.muted}`} data-testid="era-run-missing">
          <p>{t('runNotFound', { name })}</p>
        </div>
      )
    }
    if (phase === 'offline') {
      // The network is not the experiment: what was last confirmed stays, and says when that was.
      return (
        <div className={`${styles.msg} ${styles.tiny}`} role="status" data-testid="era-run-offline">
          <strong>{machine?.online === false ? t('machineOfflineDetail', { name }) : t('connectionLost', { name })}</strong>
          <p className={styles.hint}>
            {run === null
              ? t('nothingConfirmedYet', { name })
              : t('lastConfirmed', {
                  state: t(`state_${run.state}` as EraLocaleKey),
                  time: detail.syncedAt === null ? '–' : fmtTime(new Date(detail.syncedAt).toISOString()),
                })}
          </p>
          {detail.error && run !== null && <p className={styles.muted}>{detail.error}</p>}
        </div>
      )
    }
    if (run === null) return <div className={styles.muted}>{t('loading')}</div>
    if (own) {
      if (detail.upstream === null) return <div className={styles.muted}>{t('loading')}</div>
      return (
        <UpstreamRunView
          run={run}
          detail={detail.upstream}
          phase={phase}
          tab={tab}
          entry={entry}
          machine={{ name }}
          loadFile={loadFile}
          saveWhole={saveWhole}
          notice={notice}
          follow={followLog}
          onFollow={(value) => memory.setFollowLog(value)}
          onTab={setTab}
          next={next}
          onNextProjects={onProjects}
          onNextConditions={onConditions}
          sample={detail.sample}
          onReuse={reuse}
          onSample={() => runs.openSample()}
          onServers={() => memory.addMachine('ssh')}
          t={t}
        />
      )
    }
    return (
      <PluginRunView
        detail={detail}
        run={run}
        task={task}
        candidate={snapshot.candidate}
        tab={tab}
        onSelect={(id) => runs.selectCandidate(id)}
        onMetric={(metric) => runs.setMetric(metric)}
        loadFile={loadFile}
        t={t}
      />
    )
  })()

  return (
    <section className={styles.runDetail} aria-label={t('runDetailLabel')} data-testid="era-run-detail">
      <button type="button" className={`${styles.link} ${styles.back}`} onClick={onBack}>
        <Icon name="ChevronLeft" /> {t('backToList')}
      </button>
      <header className={styles.detailHead}>
        {names.title && <h1 className={styles.detailTitle} title={names.title}>{names.title}</h1>}
        {detail.sample ? <span className={`${styles.badge} ${styles.badgeQuiet}`}>{t('sampleBadge')}</span> : <StateBadge phase={phase} t={t} />}
      </header>
      <div className={styles.runMeta}>
        {!detail.sample && <span><Icon name={machine?.kind === 'local' ? 'Monitor' : 'Server'} />{name}</span>}
        <span><Icon name="Layers" />{detail.sample ? names.project : t(KIND_LABEL[names.kind])}</span>
        {!detail.sample && run && <span title={fmtTime(run.created_at)}><Icon name="Clock3" />{today ? t('todayTime', { time: when }) : when}</span>}
        {duration && <span title={detail.upstream?.finished_at ? t('endedAt', { time: fmtTime(detail.upstream.finished_at) }) : undefined}>
          <Icon name="Timer" />{duration}
        </span>}
      </div>

      {detail.sample && (
        <div className={`${styles.banner} ${styles.bannerInfo}`} data-testid="era-sample-note">
          {t('sampleBanner')}
        </div>
      )}

      {phase === 'offline' && (
        <div className={styles.row}>
          <button type="button" className={styles.button} onClick={onReconnect} data-testid="era-reconnect">
            {t('reconnect')}
          </button>
        </div>
      )}
      {detail.error && phase !== 'offline' && run !== null && <div className={`${styles.banner} ${styles.bannerError}`}>{detail.error}</div>}
      {entryRead && entry === null && own && tab === 'info' && <p className={styles.muted}>{t('entryNoLongerListed')}</p>}

      <div className={styles.segments} role="tablist" aria-label={t('runDetailTabs')} onKeyDown={(event) => tabListKeys(event, (index) => setTab(tabs[index]?.id ?? 'main'))}>
        {tabs.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`era-tab-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            aria-controls="era-tabpanel"
            className={styles.segment}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="era-tabpanel" aria-labelledby={`era-tab-${tab}`} className={styles.detailBody}>
        {body}
      </div>

      {(!detail.sample || showReuse) && (
        <div className={`${styles.apart} ${styles.divider}`}>
          {!detail.sample && (
            <p className={styles.runIdLine}>
              <strong>{t('runId')}</strong> <span className={styles.mono}>{detail.runId}</span>
              <button type="button" className={styles.iconButton} title={t('copy')} aria-label={t('copy')} onClick={() => void copyId()} data-testid="era-copy-run-id">
                <Icon name="Copy" />
              </button>
            </p>
          )}
          {showReuse && (
            <button type="button" className={styles.button} title={t('reuseHint')} onClick={reuse} data-testid="era-reuse">
              <Icon name="ClipboardCopy" /> {t('reuseConfig')}
            </button>
          )}
        </div>
      )}

      {live && (
        <div className={`${styles.divider} ${styles.detailFoot}`}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonDanger}`}
            disabled={phase === 'stopping'}
            onClick={() => setConfirm(phase === 'queued' ? 'cancel' : 'stop')}
            data-testid="era-stop"
          >
            {phase === 'stopping' ? t('state_stopping') : phase === 'queued' ? t('cancelQueue') : t('stopRun')}
          </button>
        </div>
      )}

      {confirm !== null && (
        <ConfirmDialog
          title={confirm === 'cancel' ? t('cancelQueueTitle') : t('stopTitle')}
          what={confirm === 'cancel' ? t('cancelWhat', { title: names.title, name }) : t('stopWhat', { title: names.title, name })}
          confirmLabel={confirm === 'cancel' ? t('cancelQueue') : t('confirmStopRun')}
          cancelLabel={confirm === 'cancel' ? t('keepQueued') : t('keepRunning')}
          onConfirm={() => {
            setConfirm(null)
            void runs.stop(detail.target, detail.runId)
          }}
          onCancel={() => setConfirm(null)}
          testId="era-confirm-stop"
        />
      )}
    </section>
  )
}
