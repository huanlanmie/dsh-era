import { Icon, type IconName } from './Icon.tsx'
import type { ReactElement } from 'react'
import type { EraLocaleKey, Translate } from '../locales.ts'
import type { RunPhase } from '../runstate.ts'
import styles from '../EraPanel.module.css'

const LABEL: Record<RunPhase, EraLocaleKey> = {
  loading: 'loading',
  'not-found': 'state_missing',
  offline: 'state_offline',
  queued: 'state_queued',
  stopping: 'state_stopping',
  running: 'state_running',
  done: 'state_completed',
  'log-only': 'state_completed',
  failed: 'state_failed',
  stopped: 'state_stopped',
}

const SYMBOL: Record<RunPhase, IconName> = {
  loading: 'LoaderCircle',
  'not-found': 'CircleHelp',
  offline: 'TriangleAlert',
  queued: 'Clock3',
  stopping: 'CircleStop',
  running: 'LoaderCircle',
  done: 'CircleCheck',
  'log-only': 'CircleCheck',
  failed: 'CircleX',
  stopped: 'CircleStop',
}

const TONE: Record<RunPhase, string | undefined> = {
  loading: 'badgeQuiet',
  'not-found': 'badgeQuiet',
  offline: 'badgeWarn',
  queued: 'badgeWarn',
  stopping: 'badgeWarn',
  running: 'badgeBusy',
  done: 'badgeOk',
  'log-only': 'badgeOk',
  failed: 'badgeBad',
  stopped: 'badgeQuiet',
}

/** How a run is doing, in a word and a colour. Never only a colour: the word says the same. */
export function StateBadge({ phase, t, compact }: { phase: RunPhase; t: Translate; compact?: boolean }): ReactElement {
  return (
    <span className={`${styles.badge} ${styles[TONE[phase] ?? '']}`}>
      <Icon name={!compact && SYMBOL[phase] === 'CircleCheck' ? 'Check' : SYMBOL[phase]} />
      {t(LABEL[phase])}
    </span>
  )
}
