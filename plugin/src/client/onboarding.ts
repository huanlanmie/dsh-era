/**
 * The first-run guide: what it checks before it offers to run the self-test, and what it offers
 * once the self-test is done. Pure functions over what the host and the services answered (no
 * React, no DOM), so each situation is tested without rendering the page.
 *
 * The guide never guesses. A check that has not answered yet is shown as pending, not as
 * something missing; a machine that cannot be asked says so instead of listing nothing.
 */
import type { EntryDependencyView, EntrySummary, TargetStatus } from '../wire.ts'
import type { Catalog } from './runstore.ts'
import { SELF_TEST } from './selection.ts'

export type SelfTestState =
  /** No machine is configured at all. */
  | { kind: 'no-machine' }
  /** The machine's own service is being started; `slow` once that took longer than it should. */
  | { kind: 'connecting'; slow: boolean }
  /** The local service cannot be started: its launcher was not found (`detail` says which). */
  | { kind: 'no-launcher'; detail: string }
  /** The machine cannot be reached. */
  | { kind: 'offline'; detail: string | null }
  /** The machine's service predates original entries. */
  | { kind: 'upgrade' }
  /** The machine's entries are not read yet (`problem`: why the last read failed, if it did). */
  | { kind: 'reading'; problem: string | null }
  /** The official source tree is not what it must be, or is still being verified. */
  | { kind: 'source'; state: 'missing' | 'mismatch' | 'verifying' | 'unknown'; problems: string[] }
  /** The service lists no self-test. */
  | { kind: 'unlisted' }
  /** The self-test is there but something it needs is not. */
  | { kind: 'dependency'; entry: EntrySummary; missing: EntryDependencyView[] }
  | { kind: 'ready'; entry: EntrySummary }

/** What the host half says when the local service cannot be started for want of its launcher. */
const NO_LAUNCHER = /找不到启动服务的程序/

/** How long a local service may take to come up before the user is offered a look at it. */
export const STARTUP_WINDOW_MS = 30_000

export function selfTestState(args: {
  machine: TargetStatus | null
  catalog: Catalog | undefined
  /** How long the machine has been in its current (not yet reachable) state. */
  waitedMs: number
}): SelfTestState {
  const { machine, catalog } = args
  if (machine === null) return { kind: 'no-machine' }
  if (NO_LAUNCHER.test(machine.detail ?? '')) return { kind: 'no-launcher', detail: machine.detail ?? '' }
  if (!machine.online) {
    // The plugin starts a local service itself: a moment after the panel opens it is simply not up yet.
    return machine.kind === 'local' && machine.detail === null
      ? { kind: 'connecting', slow: args.waitedMs >= STARTUP_WINDOW_MS }
      : { kind: 'offline', detail: machine.detail }
  }
  const capabilities = machine.health?.capabilities
  if (catalog?.needsUpgrade || (capabilities !== undefined && !capabilities.includes('entries'))) return { kind: 'upgrade' }
  const tree = machine.health?.upstream
  if (tree !== undefined && (tree.state === 'missing' || tree.state === 'mismatch')) return { kind: 'source', state: tree.state, problems: tree.problems }
  // While the tree is being verified the entry is listed as not ready: that is not a missing dependency.
  if (tree?.state === 'verifying') return { kind: 'source', state: 'verifying', problems: [] }
  if (catalog === undefined || catalog.entries === null) return { kind: 'reading', problem: catalog?.problem ?? null }
  const entry = catalog.entries.find((item) => item.entry_id === SELF_TEST)
  if (entry === undefined) return { kind: 'unlisted' }
  if (entry.ready) return { kind: 'ready', entry }
  return { kind: 'dependency', entry, missing: entry.dependencies.filter((item) => !item.ok) }
}

/** What a user can supply themselves, as opposed to what this machine simply does not have. */
const SUPPLIABLE: ReadonlySet<string> = new Set(['env', 'python_module', 'file', 'program'])

export type NextStep =
  /** There is a project on this machine that can start now. */
  | { kind: 'projects'; ready: EntrySummary[] }
  /** Projects are there but each lacks something; `first` is the first thing the user can supply. */
  | { kind: 'conditions'; entry: EntrySummary; first: EntryDependencyView | null; count: number }
  /** Nothing but the self-test and entries that run by hand: nothing to start from here. */
  | { kind: 'manual'; manual: EntrySummary[] }

/** What to offer once the self-test is done, going by what this machine's projects are. */
export function afterSelfTest(entries: readonly EntrySummary[] | null): NextStep {
  const others = (entries ?? []).filter((entry) => entry.entry_id !== SELF_TEST)
  const ready = others.filter((entry) => entry.launchable && entry.ready)
  if (ready.length > 0) return { kind: 'projects', ready }
  const blocked = others.filter((entry) => entry.launchable && !entry.ready)
  if (blocked.length > 0) {
    const suppliable = (entry: EntrySummary): EntryDependencyView | null => entry.dependencies.find((item) => !item.ok && SUPPLIABLE.has(item.kind)) ?? null
    const first = blocked.find((entry) => suppliable(entry) !== null) ?? blocked[0]!
    return { kind: 'conditions', entry: first, first: suppliable(first), count: blocked.length }
  }
  return { kind: 'manual', manual: others.filter((entry) => !entry.launchable) }
}

/** Whether an entry is the official self-test. */
export const isSelfTestEntry = (entry: Pick<EntrySummary, 'entry_id'>): boolean => entry.entry_id === SELF_TEST

/**
 * Whether the experiments page shows the first-run guide rather than the runs. Only once every
 * reachable machine was asked and there turned out to be no run at all: a machine that cannot be
 * asked is not an empty history, and someone who has runs is shown them.
 */
export function showGuide(args: {
  onboarding: 'skipped' | 'done' | null
  historyLoaded: boolean
  runCount: number
  anyOnline: boolean
  hasMachine: boolean
}): boolean {
  return args.onboarding === null && args.historyLoaded && args.runCount === 0 && args.anyOnline && args.hasMachine
}
