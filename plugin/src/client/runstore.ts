/**
 * Everything the experiment pages know about runs: the list across every machine, each machine's
 * projects (for their names and whether they are ready), the run being looked at, and what is
 * asked of the service on the user's behalf (start, stop). No React here — the pages render
 * snapshots of it — so its rules are tested without rendering anything.
 *
 * Rules it lives by:
 *   - a run is (machine, run id). The machine a run lives on is never taken from what the
 *     new-experiment page has selected: starting and looking are two separate things.
 *   - a machine that cannot be asked keeps what was last read of it, marked with that time;
 *     nothing is concluded about its runs meanwhile.
 *   - one click of "start" is one request id. A lost answer is asked again under the same id,
 *     so a slow start is never two runs.
 */
import type { CandidateDetail, CreateRunRequest, EntrySummary, EraEvent, RunSummary, StartEntryRequest, TargetStatus, TaskSummary, UpstreamRunDetail } from '../wire.ts'
import { describeError, EraApi, EraApiError } from './api.ts'
import { answerWasLost, entryStartBody, newRequestId, startEntrySurely, type EntryFormValues } from './entryform.ts'
import { preference } from './preference.ts'
import { appendPage, isActive, mergeRuns, pickInitial, runKind, runTitle, type ListedRun, type RunFilter, type RunKind } from './runlist.ts'
import { SAMPLE_DETAIL, SAMPLE_RUN, SAMPLE_RUN_ID } from './sample.ts'
import { runKey, SELF_TEST, splitKey } from './selection.ts'
import { isUpstream } from './upstream.ts'

/** What the store needs of the API; a test hands in an object with the same methods. */
export type RunApi = Pick<EraApi, 'candidate' | 'createRun' | 'events' | 'getRun' | 'listEntries' | 'listRuns' | 'listTasks' | 'startEntry' | 'stopRun' | 'upstreamRun'> &
  // Only a service that pages its history is asked for a page (a test's service need not have it).
  Partial<Pick<EraApi, 'pageRuns'>>

/** How often the list is read again, in polls of the selected run. */
const LIST_EVERY_N_TICKS = 5
/** A finished run is asked about again only this often, in the same polls. */
const SETTLED_EVERY_N_TICKS = 5
/** How long what is known of a machine's projects stands. */
const CATALOG_EVERY_MS = 60_000
/** How long after the last keystroke in the search box the machines are asked again. */
const SEARCH_PAUSE_MS = 250

/** What is known of the projects on one machine. */
export interface Catalog {
  entries: EntrySummary[] | null
  tasks: TaskSummary[] | null
  /** Why the entries could not be read; null when they could. */
  problem: string | null
  /** The machine's service predates original entries. */
  needsUpgrade: boolean
  readAt: number
}

export interface RunRef {
  target: string
  runId: string
}

/** The run being looked at, as last confirmed by its machine. */
export interface RunDetail extends RunRef {
  run: RunSummary | null
  upstream: UpstreamRunDetail | null
  /** The run's event log as read so far (a run of the plugin's own). */
  events: EraEvent[]
  error: string | null
  /** When the service last answered about this run; null before the first answer. */
  syncedAt: number | null
  /** The last ask did not get through: what is shown is what was last confirmed. */
  lost: boolean
  notFound: boolean
  /** The read-only sample result (sample.ts): on no machine, asked of nobody, in no list. */
  sample: boolean
}

/** A start that was sent and not yet answered. */
export interface Submit {
  /** `entry`: an original project, asked again under its request id until it answers. `task`: a task of the plugin's own, sent once. */
  kind: 'entry' | 'task'
  requestId: string
  entryId: string
  entryTitle: string
  target: string
  label: string
  /** What was sent, by input id. */
  inputs: StartEntryRequest['inputs']
  startedAt: number
  /** How many times the same request was sent. */
  attempts: number
  /** The sends stopped without an answer: whether the run started is not known. */
  unconfirmed: boolean
}

export interface CandidateView {
  id: string | null
  metric: string | null
  detail: CandidateDetail | null
  error: string | null
}

export interface RunSnapshot {
  targets: TargetStatus[]
  /** When the machines' statuses were last refreshed. */
  statusAt: number
  runs: ListedRun[]
  historyLoading: boolean
  /** Every configured machine has been asked for its runs at least once. */
  historyLoaded: boolean
  /**
   * For each machine that pages its history: where the page before the last one read begins
   * (null: that was its last page). A machine that gives its whole history is not in it.
   */
  more: Readonly<Record<string, string | null>>
  loadingMore: boolean
  catalog: Readonly<Record<string, Catalog>>
  selected: RunRef | null
  detail: RunDetail | null
  /** Keys of the runs the user asked to stop, until the service confirms how they ended. */
  stopRequested: readonly string[]
  submitting: Submit | null
  candidate: CandidateView
}

export interface RunStoreOptions {
  report?: (error: unknown) => void
  now?: () => number
  /** A run was created from here: the panel opens it. */
  onCreated?: (run: ListedRun) => void
  /** How a start whose answer is lost is asked again (the same request each time). */
  start?: { attempts?: number; pauseMs?: number }
  /** How long the machines wait for the user to stop typing before they are asked again. */
  searchPauseMs?: number
}

interface EntryRead {
  list: EntrySummary[] | null
  problem: string | null
  needsUpgrade: boolean
}

const NO_CANDIDATE: CandidateView = { id: null, metric: null, detail: null, error: null }

/** The service refused because it predates original entries (it said so with a 409). */
export function needsUpgrade(error: unknown): boolean {
  return error instanceof EraApiError && error.code === 'service-unavailable' && error.status === 409
}

const isNotFound = (error: unknown): boolean => error instanceof EraApiError && error.code === 'not-found'

/** Reads the whole event log of a run from the start. */
async function readAllEvents(api: RunApi, runId: string, target: string): Promise<EraEvent[]> {
  const events: EraEvent[] = []
  let since = 0
  for (;;) {
    const page = await api.events(runId, since, target)
    events.push(...page.events)
    if (page.next_seq === null) return events
    since = page.next_seq
  }
}

export class RunStore {
  private state: RunSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly report: (error: unknown) => void
  private readonly now: () => number
  private readonly start: { attempts: number; pauseMs: number }
  private onCreated: ((run: ListedRun) => void) | undefined
  /** Bumped whenever another run is looked at: an answer for the one before is dropped. */
  private generation = 0
  private readonly catalogGenerations = new Map<string, number>()
  private readonly catalogReads = new Map<string, number>()
  private ticks = 0
  private ticking = false
  private listing = false
  /** A refresh was asked for while one was going: it runs once more when that one is done. */
  private listingAgain = false
  private loadingMore = false
  private creating = false
  /** How the list is being looked at: a search or a status is the machines' own to answer. */
  private filter: RunFilter = { status: 'all', target: 'all', query: '' }
  private searchTimer: ReturnType<typeof setTimeout> | undefined
  /**
   * For each machine that pages its history: the cursor after the last page read without a
   * search (null: its history was read to the end at the time).
   */
  private readonly oldest = new Map<string, string | null>()
  private readonly searchPauseMs: number
  /** Set once a run was chosen (or the list was known and had none): new data never steals it. */
  private settled = false
  /** The sample result is what is being looked at. */
  private sampleOpen = false

  constructor(
    private readonly api: RunApi,
    options: RunStoreOptions = {},
  ) {
    this.report = options.report ?? (() => undefined)
    this.now = options.now ?? (() => Date.now())
    this.start = { attempts: options.start?.attempts ?? 20, pauseMs: options.start?.pauseMs ?? 3_000 }
    this.searchPauseMs = options.searchPauseMs ?? SEARCH_PAUSE_MS
    this.onCreated = options.onCreated
    this.state = {
      targets: [],
      statusAt: this.now(),
      runs: [],
      historyLoading: false,
      historyLoaded: false,
      more: {},
      loadingMore: false,
      catalog: {},
      selected: null,
      detail: null,
      stopRequested: [],
      submitting: null,
      candidate: NO_CANDIDATE,
    }
  }

  get = (): RunSnapshot => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<RunSnapshot> | ((state: RunSnapshot) => Partial<RunSnapshot>)): void {
    this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }
    for (const listener of [...this.listeners]) listener()
  }

  private patchDetail(patch: Partial<RunDetail>): void {
    if (this.state.detail === null) return
    this.set({ detail: { ...this.state.detail, ...patch } })
  }

  // ---- machines and their projects ----------------------------------------------------------------

  /** The machines as the shell last learned of them. */
  setTargets(targets: TargetStatus[]): void {
    const selected = this.state.selected
    // The sample result is on no machine: the machines changing says nothing about it.
    if (selected !== null && !this.sampleOpen && !targets.some((target) => target.name === selected.target)) {
      // The machine a looked-at run lived on is gone: there is nothing left to show of it.
      this.generation += 1
      this.set({ targets, statusAt: this.now(), selected: null, detail: null })
      return
    }
    this.set({ targets, statusAt: this.now() })
  }

  target(name: string): TargetStatus | undefined {
    return this.state.targets.find((target) => target.name === name)
  }

  private isReachable(name: string): boolean {
    return this.target(name)?.online === true
  }

  catalogOf(target: string): Catalog | undefined {
    return this.state.catalog[target]
  }

  entryOf(target: string, entryId: string | null | undefined): EntrySummary | undefined {
    return this.state.catalog[target]?.entries?.find((entry) => entry.entry_id === entryId)
  }

  taskOf(target: string, taskId: string): TaskSummary | undefined {
    return this.state.catalog[target]?.tasks?.find((task) => task.id === taskId)
  }

  /** The entries of a machine as last read; null while they were never read. */
  entries(target: string): EntrySummary[] | null {
    return this.state.catalog[target]?.entries ?? null
  }

  /** What a run is called, what its project is called, and where that project comes from. */
  namesOf(run: ListedRun): { title: string; project: string; kind: RunKind } {
    const entry = isUpstream(run) ? this.entryOf(run.target, run.entry_id) : undefined
    const task = isUpstream(run) ? undefined : this.taskOf(run.target, run.task_id)
    return { title: runTitle(run, entry, task), project: entry?.title ?? task?.title ?? '', kind: runKind(run, entry) }
  }

  /** Reads what a machine's projects are unless it was read a moment ago. */
  async ensureCatalog(target: string, force = false): Promise<void> {
    const read = this.catalogReads.get(target)
    if (!force && read !== undefined && this.now() - read < CATALOG_EVERY_MS) return
    this.catalogReads.set(target, this.now())
    const mine = (this.catalogGenerations.get(target) ?? 0) + 1
    this.catalogGenerations.set(target, mine)
    const [entryList, taskList] = await Promise.all([
      this.api.listEntries(target).then(
        (list): EntryRead => ({ list, problem: null, needsUpgrade: false }),
        (error: unknown): EntryRead => ({ list: null, problem: describeError(error), needsUpgrade: needsUpgrade(error) }),
      ),
      // A machine's tasks are a convenience here (their titles); a service without them is not an error.
      this.api.listTasks(target).catch(() => null),
    ])
    if (mine !== this.catalogGenerations.get(target)) return
    this.set((state) => ({
      catalog: {
        ...state.catalog,
        [target]: { entries: entryList.list, tasks: taskList, problem: entryList.problem, needsUpgrade: entryList.needsUpgrade, readAt: this.now() },
      },
    }))
  }

  // ---- the list -----------------------------------------------------------------------------------

  /** Whether the machine's service pages its history (an older one gives all of it at once). */
  private pages(target: TargetStatus): boolean {
    return target.health?.capabilities?.includes('runs-page') === true
  }

  /** What of the filter the machines are told: a search and a status are theirs to answer, a machine is not. */
  private askedFor(): { query?: string; state?: Exclude<RunFilter['status'], 'all'> } {
    return {
      ...(this.filter.query.trim() === '' ? {} : { query: this.filter.query.trim() }),
      ...(this.filter.status === 'all' ? {} : { state: this.filter.status }),
    }
  }

  /**
   * Remembers how the list is being looked at. A search or a status is answered by the machines
   * that page their history (the rest is filtered here), so they are asked again once the user
   * stops typing; what was read of their older pages stays.
   */
  setFilter(filter: RunFilter): void {
    const same = this.filter.query === filter.query && this.filter.status === filter.status
    this.filter = filter
    if (same || !this.state.targets.some((target) => this.pages(target))) return
    if (this.searchTimer !== undefined) clearTimeout(this.searchTimer)
    this.searchTimer = setTimeout(() => {
      this.searchTimer = undefined
      void this.refreshAll()
    }, this.searchPauseMs)
  }

  /**
   * Whether a machine's first page, as just answered, joins on to what was read of its history
   * before: the newest run known of it is on the page, and the page reaches down to (or past)
   * the oldest run known of it. Then the pages read before still follow the page without a
   * gap. Otherwise — the history grew at its old end, or grew at its new end past what was
   * read — there may be pages in between that were never read, so the reading starts again from
   * the page before this one (pages read already are not added twice).
   */
  private joinsOn(target: string, page: readonly RunSummary[]): boolean {
    const known = this.state.runs.filter((run) => run.target === target).map((run) => run.run_id).sort()
    const oldest = known[0]
    const newest = known.at(-1)
    const bottom = page.at(-1)?.run_id
    if (oldest === undefined || newest === undefined || bottom === undefined) return false
    return page.some((run) => run.run_id === newest) && bottom >= oldest
  }

  /** Asks every machine for its runs (and, now and then, for its projects). */
  async refreshAll(): Promise<void> {
    if (this.listing) {
      this.listingAgain = true
      return
    }
    this.listing = true
    this.set((state) => ({ historyLoading: state.historyLoaded ? false : true }))
    try {
      const targets = this.state.targets
      const asked = this.askedFor()
      const filtered = asked.query !== undefined || asked.state !== undefined
      const reads = await Promise.all(
        targets.map(async (target) => {
          try {
            if (this.pages(target) && this.api.pageRuns !== undefined) {
              const page = await this.api.pageRuns(asked, target.name)
              return { target: target.name, ok: true as const, runs: page.runs, next: page.next, filtered }
            }
            return { target: target.name, ok: true as const, runs: await this.api.listRuns(target.name) }
          } catch {
            // An unreachable machine contributes what was last seen of it, not an error.
            return { target: target.name, ok: false as const }
          }
        }),
      )
      for (const name of this.oldest.keys()) if (!targets.some((target) => target.name === name)) this.oldest.delete(name)
      // Where the page before begins. Without a search the list is the machine's history as far
      // as it was read: a page read before is not left to be asked for twice — unless the history
      // changed so that pages the list never saw may lie between.
      const more: Record<string, string | null> = {}
      for (const read of reads) {
        if (!read.ok || read.next === undefined) continue
        if (read.filtered === true) more[read.target] = read.next
        else {
          if (read.next === null) this.oldest.set(read.target, null)
          else if (this.oldest.get(read.target) === undefined || !this.joinsOn(read.target, read.runs)) this.oldest.set(read.target, read.next)
          more[read.target] = this.oldest.get(read.target) ?? null
        }
      }
      this.set((state) => ({
        runs: mergeRuns(state.runs, reads, targets.map((target) => target.name), this.now()),
        more,
        historyLoading: false,
        historyLoaded: true,
      }))
      this.settle()
      await Promise.all(targets.filter((target) => target.online).map((target) => this.ensureCatalog(target.name)))
    } finally {
      this.listing = false
      if (this.listingAgain) {
        this.listingAgain = false
        void this.refreshAll()
      }
    }
  }

  /**
   * Reads the page before the last one read, of every machine the list shows that has one. A
   * machine that does not answer keeps its page to be asked for again.
   */
  async loadMore(): Promise<void> {
    // Kept bound to its object: it is a method, and it is called on its own below.
    const pageRuns = this.api.pageRuns?.bind(this.api)
    if (this.loadingMore || pageRuns === undefined) return
    const asked = this.askedFor()
    const filtered = asked.query !== undefined || asked.state !== undefined
    const waits = Object.entries(this.state.more).flatMap(([name, cursor]) =>
      cursor !== null && (this.filter.target === 'all' || name === this.filter.target) && this.isReachable(name) ? [[name, cursor] as const] : [],
    )
    if (waits.length === 0) return
    this.loadingMore = true
    this.set({ loadingMore: true })
    try {
      const pages = await Promise.all(
        waits.map(async ([target, before]) => {
          try {
            const page = await pageRuns({ ...asked, before }, target)
            return { target, ok: true as const, runs: page.runs, next: page.next }
          } catch {
            return { target, ok: false as const }
          }
        }),
      )
      this.set((state) => ({
        runs: pages.reduce((runs, page) => (page.ok ? appendPage(runs, page, this.now()) : runs), state.runs),
        more: {
          ...state.more,
          ...Object.fromEntries(pages.flatMap((page) => (page.ok ? [[page.target, page.next]] : []))),
        },
      }))
      for (const page of pages) if (page.ok && !filtered) this.oldest.set(page.target, page.next)
    } finally {
      this.loadingMore = false
      this.set({ loadingMore: false })
    }
  }

  /** Whether a machine's runs are known as of now (it answered, or it has none to hide). */
  private asked(name: string): boolean {
    return this.state.runs.some((run) => run.target === name && !run.stale) || this.isReachable(name)
  }

  /**
   * Chooses the run to show when the user has not chosen one: the one they looked at last time
   * if it is still there, else what is still going, else the newest. A machine that could not be
   * asked yet leaves the question open rather than settling on something else.
   */
  private settle(): void {
    if (this.settled) return
    const saved = splitKey(preference.lastRun())
    const found = saved === null ? undefined : this.state.runs.find((run) => run.target === saved.target && run.run_id === saved.runId)
    if (found !== undefined && saved !== null) {
      this.settled = true
      this.lookAt(saved, false)
      return
    }
    // The run looked at last time is older than the first page of its machine: it is looked at all
    // the same — the machine is asked for it by its id, not found in a list.
    if (saved !== null && this.state.more[saved.target] !== undefined && this.isReachable(saved.target)) {
      this.settled = true
      this.lookAt(saved, false)
      return
    }
    if (saved !== null && !this.asked(saved.target)) return
    this.settled = true
    const run = pickInitial(this.state.runs)
    if (run !== null) this.lookAt({ target: run.target, runId: run.run_id }, false)
  }

  select(target: string, runId: string): void {
    this.settled = true
    this.lookAt({ target, runId }, true)
  }

  private lookAt(ref: RunRef, remember: boolean): void {
    const current = this.state.selected
    if (current !== null && current.target === ref.target && current.runId === ref.runId) return
    if (remember) preference.saveLastRun(runKey(ref.target, ref.runId))
    this.sampleOpen = false
    this.generation += 1
    this.set({ selected: ref, detail: null, candidate: NO_CANDIDATE })
    void this.loadDetail()
  }

  /**
   * Opens the read-only sample result (sample.ts) in place of a run. It is in no list and on no
   * machine: nothing is asked for it, it is not remembered as the run looked at last, and a
   * refresh of the machines does not close it.
   */
  openSample(): void {
    this.settled = true
    this.sampleOpen = true
    this.generation += 1
    this.set({ selected: { target: '', runId: SAMPLE_RUN_ID }, detail: null, candidate: NO_CANDIDATE })
    void this.loadDetail()
  }

  /** A run another page started or asks to open (a baseline validation, a run just created). */
  adopt(run: RunSummary, target: string): void {
    this.created(run, target)
  }

  /** Opens a run by its id on its machine, and reads the list again so the row is there too. */
  openRun(target: string, runId: string): void {
    this.settled = true
    this.lookAt({ target, runId }, true)
    void this.refreshAll()
  }

  /** Reads the selected run's whole record again (after an interruption). */
  async resync(): Promise<void> {
    await this.refreshAll()
    this.generation += 1
    this.set({ detail: null })
    await this.loadDetail()
  }

  /** One poll: the selected run, and now and then the list. */
  async tick(): Promise<void> {
    if (this.ticking) return
    if (typeof document !== 'undefined' && document.hidden) return
    this.ticking = true
    try {
      this.ticks += 1
      await this.pollDetail()
      if (this.ticks % LIST_EVERY_N_TICKS === 0) await this.refreshAll()
    } finally {
      this.ticking = false
    }
  }

  private async loadDetail(): Promise<void> {
    const ref = this.state.selected
    if (ref === null) return
    if (this.sampleOpen) {
      this.set({
        detail: { ...ref, run: SAMPLE_RUN, upstream: SAMPLE_DETAIL, events: [], error: null, syncedAt: null, lost: false, notFound: false, sample: true },
        candidate: NO_CANDIDATE,
      })
      return
    }
    const mine = this.generation
    const reachable = this.isReachable(ref.target)
    this.set({
      detail: { ...ref, run: null, upstream: null, events: [], error: null, syncedAt: null, lost: !reachable, notFound: false, sample: false },
      candidate: NO_CANDIDATE,
    })
    if (reachable) await this.readDetail(mine, ref)
  }

  private async readDetail(mine: number, ref: RunRef): Promise<void> {
    try {
      const summary = await this.api.getRun(ref.runId, ref.target)
      if (mine !== this.generation) return
      const confirmed = { run: summary, error: null, lost: false, notFound: false, syncedAt: this.now() }
      if (isUpstream(summary)) {
        // An original run has no event log of the plugin's: what it is, is in its own record.
        this.patchDetail(confirmed)
        try {
          const own = await this.api.upstreamRun(ref.runId, ref.target)
          if (mine === this.generation) this.patchDetail({ upstream: own })
        } catch (error) {
          if (mine === this.generation) this.patchDetail({ error: describeError(error) })
        }
        return
      }
      const events = await readAllEvents(this.api, ref.runId, ref.target)
      if (mine !== this.generation) return
      this.patchDetail({ ...confirmed, events })
      this.openLeader(summary, events)
    } catch (error) {
      if (mine !== this.generation) return
      this.patchDetail({ error: describeError(error), lost: !isNotFound(error), notFound: isNotFound(error), syncedAt: this.now() })
    }
  }

  /** A run that just produced its first evaluated candidate: open the leader, so the page is never empty for long. */
  private openLeader(run: RunSummary, events: EraEvent[]): void {
    if (this.state.candidate.id !== null) return
    const leader = run.best?.candidate_id ?? events.find((event) => event.type === 'candidate.evaluated')?.data.candidate_id ?? null
    if (leader !== null) this.selectCandidate(leader)
  }

  private async pollDetail(): Promise<void> {
    const detail = this.state.detail
    // The sample result never changes: there is nobody to ask about it.
    if (detail === null || detail.sample) return
    if (detail.run === null || detail.lost || detail.notFound) {
      // Nothing is confirmed yet, or the last ask did not get through: read the whole record again.
      if (detail.run === null && !this.isReachable(detail.target)) return
      await this.readDetail(this.generation, detail)
      return
    }
    const { target, runId, run } = detail
    // A finished run changes only if someone else changes it: it is asked about now and then.
    if (!isActive(run) && this.ticks % SETTLED_EVERY_N_TICKS !== 0) return
    const mine = this.generation
    try {
      const own = isUpstream(run)
      const since = detail.events.at(-1)?.seq ?? 0
      const [summary, page, record] = await Promise.all([
        this.api.getRun(runId, target),
        own ? Promise.resolve(null) : this.api.events(runId, since, target),
        own ? this.api.upstreamRun(runId, target) : Promise.resolve(null),
      ])
      if (mine !== this.generation) return
      const patch: Partial<RunDetail> = { run: summary, syncedAt: this.now(), lost: false, error: null }
      if (record !== null) patch.upstream = record
      if (page !== null && page.events.length > 0) patch.events = [...detail.events, ...page.events]
      this.patchDetail(patch)
      if (!isActive(summary)) this.set((state) => ({ stopRequested: state.stopRequested.filter((key) => key !== runKey(target, runId)) }))
      this.set((state) => ({
        runs: state.runs.map((listed) => (listed.target === target && listed.run_id === summary.run_id ? { ...summary, target, syncedAt: listed.syncedAt, stale: false } : listed)),
      }))
      if (page !== null && page.events.length > 0 && this.state.candidate.id !== null) void this.readCandidate()
      if (page !== null && page.events.length > 0) this.openLeader(summary, this.state.detail?.events ?? detail.events)
    } catch (error) {
      if (mine !== this.generation) return
      // The run is not failed because the network is: what was last confirmed stays, and says so.
      this.patchDetail({ lost: true, error: describeError(error) })
    }
  }

  // ---- the candidate of a run of the plugin's own -------------------------------------------------

  selectCandidate(id: string | null): void {
    if (this.state.candidate.id === id) return
    this.set({ candidate: { ...this.state.candidate, id, detail: null, error: null } })
    void this.readCandidate()
  }

  setMetric(metric: string): void {
    this.set({ candidate: { ...this.state.candidate, metric } })
  }

  /** Reads the selected candidate again (its record changes while it runs). */
  async readCandidate(): Promise<void> {
    const { detail, candidate } = this.state
    if (detail === null || candidate.id === null) return
    const mine = this.generation
    try {
      const result = await this.api.candidate(detail.runId, candidate.id, detail.target)
      if (mine !== this.generation || this.state.candidate.id !== candidate.id) return
      this.set({ candidate: { ...this.state.candidate, detail: result, error: null } })
    } catch (error) {
      // Superseded by a newer selection: its failure is not worth showing.
      if (mine !== this.generation || this.state.candidate.id !== candidate.id) return
      this.set({ candidate: { ...this.state.candidate, error: describeError(error) } })
    }
  }

  // ---- starting -----------------------------------------------------------------------------------

  /** Starts the official self-test on a machine. */
  startSelfTest(target: string): Promise<RunSummary | null> {
    const entry = this.entryOf(target, SELF_TEST)
    if (entry === undefined) return Promise.resolve(null)
    return this.startEntry(entry, {}, { target })
  }

  /**
   * Starts an original project with only what its descriptor declares. The request goes under
   * the id of this one click; an answer that has to be asked for again is the same run.
   */
  async startEntry(entry: EntrySummary, values: EntryFormValues, extra: { target: string; label?: string }): Promise<RunSummary | null> {
    if (this.state.submitting !== null) return null
    const body = entryStartBody(entry, values, { label: extra.label, requestId: newRequestId() })
    const submit: Submit = {
      kind: 'entry',
      requestId: body.request_id!,
      entryId: entry.entry_id,
      entryTitle: entry.title,
      target: extra.target,
      label: extra.label ?? '',
      inputs: body.inputs ?? {},
      startedAt: this.now(),
      attempts: 0,
      unconfirmed: false,
    }
    this.set({ submitting: submit })
    return this.sendEntry(submit, body)
  }

  private async sendEntry(submit: Submit, body: StartEntryRequest): Promise<RunSummary | null> {
    try {
      const created = await startEntrySurely(
        async (toSend) => {
          this.set((state) => ({ submitting: state.submitting === null ? null : { ...state.submitting, attempts: state.submitting.attempts + 1 } }))
          return this.api.startEntry(submit.entryId, toSend, submit.target)
        },
        body,
        this.start,
      )
      this.created(created, submit.target)
      return created
    } catch (error) {
      if (answerWasLost(error)) {
        // Whether the run started is not known. The same request id answers that question; a new one would be a new run.
        this.set((state) => ({ submitting: state.submitting === null ? null : { ...state.submitting, unconfirmed: true } }))
        return null
      }
      this.set({ submitting: null })
      this.report(error)
      return null
    }
  }

  /** Asks again whether a start that got no answer did start (the same request, so never a second run). */
  confirmSubmit(): Promise<RunSummary | null> {
    const submit = this.state.submitting
    if (submit === null) return Promise.resolve(null)
    return this.sendEntry({ ...submit, unconfirmed: false }, { inputs: submit.inputs, ...(submit.label === '' ? {} : { label: submit.label }), request_id: submit.requestId })
  }

  /** Stops asking about a start that got no answer. The run may exist: the list says so. */
  async abandonSubmit(): Promise<void> {
    this.set({ submitting: null })
    await this.refreshAll()
  }

  /** Starts a task of the plugin's own. Nothing here makes a repeated send the same run, so it is sent once. */
  async createRun(body: CreateRunRequest, target: string, title = body.task_id): Promise<RunSummary | null> {
    if (this.creating || this.state.submitting !== null) return null
    this.creating = true
    this.set({ submitting: { kind: 'task', requestId: '', entryId: body.task_id, entryTitle: title, target, label: body.label ?? '', inputs: {}, startedAt: this.now(), attempts: 1, unconfirmed: false } })
    try {
      const created = await this.api.createRun(body, target)
      this.created(created, target)
      return created
    } catch (error) {
      this.set({ submitting: null })
      this.report(error)
      return null
    } finally {
      this.creating = false
    }
  }

  private created(run: RunSummary, target: string): void {
    const listed: ListedRun = { ...run, target, syncedAt: this.now(), stale: false }
    this.set((state) => ({
      submitting: null,
      runs: [listed, ...state.runs.filter((other) => !(other.target === target && other.run_id === run.run_id))],
    }))
    this.select(target, run.run_id)
    this.onCreated?.(listed)
  }

  /** Lets a page say what happens when a run is created from here. */
  onRunCreated(listener: ((run: ListedRun) => void) | undefined): void {
    this.onCreated = listener
  }

  // ---- stopping -----------------------------------------------------------------------------------

  /**
   * Asks the service to stop a run (or to drop it from the queue). Until the service reports
   * how the run ended, the page shows it as stopping; if it finished on its own in the meantime,
   * that is what is shown.
   */
  async stop(target: string, runId: string): Promise<void> {
    const key = runKey(target, runId)
    this.set((state) => ({ stopRequested: [...state.stopRequested, key] }))
    try {
      const result = await this.api.stopRun(runId, target)
      if (!result.accepted) this.set((state) => ({ stopRequested: state.stopRequested.filter((other) => other !== key) }))
      await this.pollDetail()
    } catch (error) {
      this.set((state) => ({ stopRequested: state.stopRequested.filter((other) => other !== key) }))
      this.report(error)
    }
  }

  isStopRequested(target: string, runId: string): boolean {
    return this.state.stopRequested.includes(runKey(target, runId))
  }
}
