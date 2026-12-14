/**
 * What the panel keeps between two openings: where the user was, and a few choices that harm
 * nobody. A draft, a prompt, a credential or a private path is never written here — those live
 * in the session only (see memory.ts).
 */
import type { EraTab } from './shell.ts'

/** `null`: the first-run guide is still to be shown. */
export type Onboarding = 'skipped' | 'done'

const TAB_KEY = 'dsh-era:tab'
const LAST_RUN_KEY = 'dsh-era:last-run'
const ONBOARDING_KEY = 'dsh-era:onboarding'
const APPEARANCE_KEY = 'dsh-era:appearance'
const FOLLOW_LOG_KEY = 'dsh-era:follow-log'

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null
  } catch {
    return null // a denied store reads as empty
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key)
    else globalThis.localStorage?.setItem(key, value)
  } catch {
    // A denied or full store keeps the old value; that changes nothing else.
  }
}

const TABS: ReadonlySet<string> = new Set<EraTab>(['experiments', 'projects', 'servers', 'settings'])

export const preference = {
  appearance(): 'light' | 'dark' | undefined {
    const saved = read(APPEARANCE_KEY)
    return saved === 'dark' || saved === 'light' ? saved : undefined
  },
  saveAppearance(value: 'light' | 'dark'): void {
    write(APPEARANCE_KEY, value)
  },
  tab(): EraTab {
    const saved = read(TAB_KEY)
    // What the tabs were called before the redesign.
    if (saved === 'tasks') return 'projects'
    if (saved === 'model') return 'settings'
    return saved !== null && TABS.has(saved) ? (saved as EraTab) : 'experiments'
  },
  saveTab(tab: EraTab): void {
    write(TAB_KEY, tab)
  },
  /** The run the user last looked at, as its key (machine and run id); null when none was chosen. */
  lastRun(): string | null {
    return read(LAST_RUN_KEY)
  },
  saveLastRun(key: string): void {
    write(LAST_RUN_KEY, key)
  },
  onboarding(): Onboarding | null {
    const saved = read(ONBOARDING_KEY)
    return saved === 'skipped' || saved === 'done' ? saved : null
  },
  saveOnboarding(value: Onboarding): void {
    write(ONBOARDING_KEY, value)
  },
  followLog(): boolean {
    return read(FOLLOW_LOG_KEY) !== '0'
  },
  saveFollowLog(value: boolean): void {
    write(FOLLOW_LOG_KEY, value ? '1' : '0')
  },
}
