import type { ReactElement } from 'react'
import { useState } from 'react'
import type { TargetStatus } from '../../wire.ts'
import type { Translate } from '../locales.ts'
import type { SelfTestState } from '../onboarding.ts'
import { fmtTime } from '../format.ts'
import styles from '../EraPanel.module.css'

interface Props {
  state: SelfTestState
  /** The machine the self-test would run on (null when none is configured). */
  machine: TargetStatus | null
  /** Where the local service is started from, when the machine is this one. */
  launcher: string
  /** When the machines were last asked how they are. */
  checkedAt: number
  busy: boolean
  onStart: () => void
  onProjects: () => void
  onServers: (kind: 'local' | 'ssh') => void
  onRecheck: () => void
  t: Translate
}

type Tone = 'ok' | 'busy' | 'alert' | 'bad' | 'quiet'

const toneOf: Record<Tone, string | undefined> = {
  ok: styles.statusOk,
  busy: styles.statusBusy,
  alert: styles.statusAlert,
  bad: styles.statusBad,
  quiet: styles.statusQuiet,
}

function Status({ tone, children }: { tone: Tone; children: string }): ReactElement {
  return <span className={`${styles.status} ${toneOf[tone]}`}>{children}</span>
}

function Check({ name, status, tone, caption }: { name: string; status: string; tone: Tone; caption?: string }): ReactElement {
  return (
    <div className={styles.check}>
      <div className={styles.checkText}>
        <strong>{name}</strong>
        {caption ? <small>{caption}</small> : null}
      </div>
      <Status tone={tone}>{status}</Status>
    </div>
  )
}

/**
 * What a first-time user sees: one thing to do (run the official self-test), what the three
 * checks behind its button found, and where to go instead. The button follows the checks: it
 * is only "run the self-test" when that can succeed, and names the first thing to fix otherwise.
 */
export function Welcome({ state, machine, launcher, checkedAt, busy, onStart, onProjects, onServers, onRecheck, t }: Props): ReactElement {
  const [steps, setSteps] = useState(false)
  const name = machine?.name ?? ''
  const kind = machine?.kind ?? null
  const tree = machine?.health?.upstream
  const isLocal = kind === 'local'

  // ---- the three checks ------------------------------------------------------------------------------
  const service: { status: string; tone: Tone; caption: string } = machine === null
    ? { status: t('status_none'), tone: 'quiet', caption: '' }
    : state.kind === 'connecting'
      ? { status: t('status_connecting'), tone: 'busy', caption: t(kind === 'local' ? 'kind_local' : 'kind_ssh') }
      : machine.online
        ? { status: t('online'), tone: 'ok', caption: t(kind === 'local' ? 'managedByDsh' : kind === 'ssh' ? 'kind_ssh' : 'kind_url') }
        : { status: t('offline'), tone: 'bad', caption: t(kind === 'local' ? 'kind_local' : kind === 'ssh' ? 'kind_ssh' : 'kind_url') }

  const source: { status: string; tone: Tone; caption: string } = !machine?.online
    ? { status: t('status_pending'), tone: 'quiet', caption: '' }
    : state.kind === 'upgrade'
      ? { status: t('status_notReported'), tone: 'quiet', caption: t('serviceTooOld') }
      : tree === undefined
        ? { status: t('status_notReported'), tone: 'quiet', caption: t('tree_unknown') }
        : tree.state === 'verified'
          ? { status: t('status_verified'), tone: 'ok', caption: t('tree_verified', { commit: tree.commit.slice(0, 12) }) }
          : tree.state === 'verifying'
            ? { status: t('status_verifying'), tone: 'busy', caption: t('lastChecked', { time: fmtTime(new Date(checkedAt).toISOString()) }) }
            : tree.state === 'missing'
              ? { status: t('status_missing'), tone: 'alert', caption: t('tree_missing') }
              : tree.state === 'mismatch'
                ? { status: t('status_mismatch'), tone: 'bad', caption: t('tree_mismatch') }
                : { status: t('status_notReported'), tone: 'quiet', caption: t('tree_unknown') }

  const missing = state.kind === 'dependency' ? state.missing.map((item) => item.label).join(t('sep')) : ''
  const selfTest: { status: string; tone: Tone; caption: string } =
    state.kind === 'ready'
      ? { status: t('status_runnable'), tone: 'ok', caption: t('selfTestWhat') }
      : state.kind === 'dependency'
        ? { status: t('status_missingNamed', { names: missing }), tone: 'alert', caption: t('selfTestWhat') }
        : state.kind === 'upgrade'
          ? { status: t('status_needsUpgrade'), tone: 'alert', caption: t('selfTestWhat') }
          : state.kind === 'unlisted'
            ? { status: t('status_notProvided'), tone: 'alert', caption: t('selfTestWhat') }
            : state.kind === 'source' || state.kind === 'reading' || state.kind === 'connecting'
              ? { status: t('status_checking'), tone: 'busy', caption: t('selfTestWhat') }
              : { status: t('status_pending'), tone: 'quiet', caption: t('selfTestWhat') }

  // ---- what the page asks of the user ----------------------------------------------------------------
  const lead = ((): { title: string; text: string } => {
    switch (state.kind) {
      case 'ready':
        return { title: t('welcomeTitle'), text: t('welcomeText') }
      case 'connecting':
        return { title: t('connectingTitle', { name }), text: state.slow ? t('connectingSlow') : t('connectingText') }
      case 'no-launcher':
        return { title: t('noLauncherTitle', { name }), text: t('noLauncherText') }
      case 'no-machine':
        return { title: t('noMachineTitle'), text: t('noMachineText') }
      case 'offline':
        return { title: t('offlineTitle', { name }), text: state.detail ?? t('offlineText') }
      case 'upgrade':
        return { title: t('upgradeTitle', { name }), text: t('upgradeText') }
      case 'source':
        return state.state === 'verifying'
          ? { title: t('verifyingTitle', { name }), text: t('verifyingText') }
          : { title: t(state.state === 'missing' ? 'sourceMissingTitle' : 'sourceMismatchTitle', { name }), text: t('sourceText') }
      case 'reading':
        return { title: t('readingTitle', { name }), text: state.problem ?? t('readingText') }
      case 'unlisted':
        return { title: t('unlistedTitle', { name }), text: t('unlistedText') }
      case 'dependency':
        return { title: t('dependencyTitle', { names: missing }), text: t('dependencyText', { python: state.entry.interpreter || t('thisService') }) }
    }
  })()

  const runLabel = machine === null ? '' : isLocal ? t('runSelfTestLocal') : t('runSelfTestOn', { name })
  const action = ((): ReactElement => {
    switch (state.kind) {
      case 'ready':
      case 'connecting':
      case 'reading':
        return (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={onStart} disabled={state.kind !== 'ready' || busy} data-testid="era-self-test">
            {busy ? t('starting') : state.kind === 'ready' ? runLabel : t('status_checking')}
          </button>
        )
      case 'no-launcher':
        return (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={() => onServers('local')}>
            {t('chooseLauncher')}
          </button>
        )
      case 'no-machine':
      case 'offline':
        return (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={() => onServers(state.kind === 'no-machine' ? 'local' : machine?.kind === 'local' ? 'local' : 'ssh')}>
            {state.kind === 'no-machine' ? t('setUpLocal') : t('reconnect')}
          </button>
        )
      case 'upgrade':
        return kind === 'url' ? (
          <span className={styles.muted}>{t('askMaintainer')}</span>
        ) : (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={() => onServers(kind === 'local' ? 'local' : 'ssh')}>
            {kind === 'ssh' ? t('viewDeploy') : t('howToUpgrade')}
          </button>
        )
      case 'source':
        return (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={() => (state.state === 'verifying' ? onRecheck() : setSteps(true))} disabled={state.state === 'verifying'}>
            {state.state === 'verifying' ? t('status_verifying') : t('viewFixSteps')}
          </button>
        )
      case 'unlisted':
      case 'dependency':
        return (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={onRecheck}>
            {t('recheck')}
          </button>
        )
    }
  })()

  const detail = ((): ReactElement | null => {
    if (state.kind === 'dependency') {
      const python = state.entry.interpreter
      return (
        <div className={styles.notice} data-testid="era-self-test-fix">
          <p>{t('dependencySteps', { command: python === '' ? 'python -m pip install absl-py' : `"${python}" -m pip install absl-py` })}</p>
          <p className={styles.muted}>{t('dependencyThenRecheck')}</p>
        </div>
      )
    }
    if (state.kind === 'source' && steps) {
      return (
        <div className={styles.notice}>
          <strong>{t('fixOnMachine', { name })}</strong>
          {state.problems.length > 0 ? (
            <ul className={styles.changes}>
              {state.problems.slice(0, 20).map((problem) => (
                <li key={problem} className={styles.mono}>
                  {problem}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>{t('noProblemsListed')}</p>
          )}
          <p className={styles.muted}>{t('sourceFixHint')}</p>
          <button type="button" className={styles.button} onClick={onRecheck}>
            {t('recheck')}
          </button>
        </div>
      )
    }
    if (state.kind === 'upgrade' && (isLocal || kind === 'ssh')) {
      return (
        <div className={styles.notice}>
          <strong>{isLocal ? t('localLauncher', { path: launcher || t('autoDetected') }) : t('sshUpgradeHint', { name })}</strong>
          <p className={styles.muted}>{isLocal ? t('localUpgradeHint') : t('sshUpgradeHow')}</p>
        </div>
      )
    }
    if (state.kind === 'connecting' && state.slow) {
      return (
        <div className={styles.notice}>
          <p>{t('localLauncher', { path: launcher || t('autoDetected') })}</p>
          <button type="button" className={styles.link} onClick={onRecheck}>
            {t('reconnect')}
          </button>
        </div>
      )
    }
    return null
  })()

  return (
    <div className={styles.welcome} data-testid="era-welcome">
      <div className={styles.welcomeLead}>
        <span className={`${styles.tagline} ${state.kind === 'ready' ? styles.okText : styles.muted}`}>
          {state.kind === 'ready' ? t('machineReady', { name }) : state.kind === 'connecting' ? t('machineConnecting', { name }) : ''}
        </span>
        <h1>{lead.title}</h1>
        <p>{lead.text}</p>
        {action}
        {detail}
      </div>
      <div className={styles.box}>
        <Check name={t('checkService', { name: name || t('target') })} status={service.status} tone={service.tone} caption={service.caption} />
        <Check name={t('checkSource')} status={source.status} tone={source.tone} caption={source.caption} />
        <Check name={t('checkSelfTest')} status={selfTest.status} tone={selfTest.tone} caption={selfTest.caption} />
      </div>
      <div className={`${styles.welcomeSupport} ${styles.divider}`}>
        <div>
          <strong>{t('haveProject')}</strong>
          <p className={styles.muted}>{t('haveProjectText')}</p>
        </div>
        <div className={styles.row}>
          <button type="button" className={styles.button} onClick={onProjects}>
            {t('chooseProject')}
          </button>
          <button type="button" className={styles.button} onClick={() => onServers('ssh')}>
            {t('connectServer')}
          </button>
        </div>
      </div>
    </div>
  )
}
