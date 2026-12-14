/**
 * What the panel remembers while it is open, whichever page last held it. A page is unmounted
 * when the user leaves its tab; what must survive that — a form half filled in, the machine a
 * deploy goes to, where "back" leads — lives here.
 *
 * Only navigation and harmless preferences are persisted (preference.ts). A draft holds what the
 * user typed for a project, so it lasts this session and no longer.
 */
import type { EraTab } from './shell.ts'
import { draftKey, type ExperimentDraft } from './draft.ts'
import { preference, type Onboarding } from './preference.ts'
import { emptyRegistration, type Registration } from './registration.ts'
import type { RunSource } from './reuse.ts'
import type { RunFilter } from './runlist.ts'
import type { DeployVerdict } from './serverform.ts'
import type { SyncReport } from './tasksync.ts'
import type { DeployJobInfo, EntryRegistrationView } from '../wire.ts'

/** How the new-experiment page opens. */
export interface ComposeRequest {
  /** The machine to start on; the one used last, else the default, when omitted. */
  target?: string
  /** `entry:<id>` or `task:<id>`; the page keeps whatever it had when omitted. */
  project?: string
  /** Fill the page from this run ("用此配置新建"). Applied once, on the page it is opened for. */
  fromRun?: RunSource
}

/** A deploy as the panel saw it last: the job lives in the host, this is what was read of it. */
export interface DeployMemory {
  /** The machine the service is deployed to. */
  name: string
  jobId: string
  lines: string[]
  done: boolean
  ok: boolean | null
  startedAt: number
  /** Whether the server had a service when the deploy began: what a failure may have put back. */
  hadService: boolean
  /** A restart of the host cut the deploy short: how it ended is not known here. */
  interrupted: boolean
  /** What became of an interrupted deploy, once the server was asked what is true now. */
  verdict: DeployVerdict | null
  /** Read from the host's own record (after a restart): its log is still to be read. */
  fromRecord: boolean
  /** How many times the server was asked what became of a deploy that was cut short. */
  checks: number
}

/** The registration form as it was left: the draft, the step, and what the machine said of it. */
export interface RegistrationForm {
  draft: Registration
  step: number
  /** The machine's word about a draft, nothing written; `of` is the draft it is about. */
  preview: { of: string; view: EntryRegistrationView } | null
  /** The user agreed to write over an entry of that id. */
  replace: boolean
  /** The entry as the machine lists it since the save; null until then. */
  saved: EntryRegistrationView | null
}

export interface PanelState {
  tab: EraTab
  /** The new-experiment page is open with this starting point (null: it is closed). */
  compose: ComposeRequest | null
  drafts: Readonly<Record<string, ExperimentDraft>>
  filter: RunFilter
  /** On a narrow panel one of the two is shown at a time. */
  pane: 'list' | 'detail'
  /** null: the first-run guide has neither been done nor skipped. */
  onboarding: Onboarding | null
  /** Whether a running log follows its newest output. */
  followLog: boolean
  deploys: Readonly<Record<string, DeployMemory>>
  /** The servers page opens with the form of a new machine of this kind. */
  serverIntent: 'local' | 'ssh' | null
  /** The machine being added was asked for from somewhere (a draft, the guide): once it is saved, go back there with it. */
  useAfterSave: boolean
  /** What the new-experiment page had expanded, and the field to focus when it is shown again. */
  composerUi: { focus: string | null; expanded: Readonly<Record<string, boolean>> }
  /** The machine and project the new-experiment page was last on. */
  composerLast: { target: string; project: string } | null
  /** The machine whose projects the projects page shows. */
  projectsMachine: string | null
  /** The project the projects page opens with its conditions shown. */
  focusProject: string | null
  /** The registration form as it was left (null: the form is closed). */
  registration: RegistrationForm | null
  /** What the last save of each task became on each machine: a sync that failed stays findable. */
  syncReports: Readonly<Record<string, SyncReport>>
}

export class PanelMemory {
  private state: PanelState
  private readonly listeners = new Set<() => void>()

  constructor() {
    this.state = {
      tab: preference.tab(),
      compose: null,
      drafts: {},
      filter: { status: 'all', target: 'all', query: '' },
      pane: 'list',
      onboarding: preference.onboarding(),
      followLog: preference.followLog(),
      deploys: {},
      serverIntent: null,
      useAfterSave: false,
      composerUi: { focus: null, expanded: {} },
      composerLast: null,
      projectsMachine: null,
      focusProject: null,
      registration: null,
      syncReports: {},
    }
  }

  /** The machines whose deploys the panel knows first-hand: the host's record is not asked about them again. */
  private readonly adopted = new Set<string>()

  get = (): PanelState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<PanelState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of [...this.listeners]) listener()
  }

  openTab(tab: EraTab): void {
    preference.saveTab(tab)
    this.set({ tab, serverIntent: tab === 'servers' ? this.state.serverIntent : null })
  }

  openCompose(request: ComposeRequest = {}): void {
    this.openTab('experiments')
    this.set({ compose: request, pane: 'list' })
  }

  /** Changes how the open new-experiment page starts (the machine or the project picked on it). */
  patchCompose(patch: Partial<ComposeRequest>): void {
    if (this.state.compose !== null) this.set({ compose: { ...this.state.compose, ...patch } })
  }

  setComposerLast(last: { target: string; project: string }): void {
    this.set({ composerLast: last })
  }

  setProjectsMachine(name: string | null): void {
    this.set({ projectsMachine: name })
  }

  /** Asks the projects page to open with one project's conditions shown. */
  setFocusProject(entryId: string): void {
    this.set({ focusProject: entryId })
  }

  /** The project to open on, once. */
  takeFocusProject(): string | null {
    const id = this.state.focusProject
    if (id !== null) this.set({ focusProject: null })
    return id
  }

  closeCompose(): void {
    this.set({ compose: null })
  }

  /** Asks the servers page for a new machine; once it is saved, the user goes back to what asked for it. */
  addMachine(kind: 'local' | 'ssh'): void {
    this.openTab('servers')
    this.set({ serverIntent: kind, useAfterSave: true })
  }

  machineSaved(name: string | null): void {
    const { useAfterSave } = this.state
    this.set({ serverIntent: null, useAfterSave: false })
    if (!useAfterSave || name === null) return
    // Back to the draft with the machine selected, else to the page that offered the server.
    this.openTab('experiments')
    if (this.state.compose !== null) this.set({ compose: { ...this.state.compose, target: name } })
    else this.set({ projectsMachine: name })
  }

  putDraft(draft: ExperimentDraft): void {
    this.set({ drafts: { ...this.state.drafts, [draftKey(draft.target, draft.project, draft.version)]: draft } })
  }

  /** The draft for a machine, a project and its version; null when nothing was filled in. */
  draft(target: string, project: string, version: string): ExperimentDraft | null {
    return this.state.drafts[draftKey(target, project, version)] ?? null
  }

  dropDraft(target: string, project: string, version: string): void {
    const key = draftKey(target, project, version)
    const { [key]: _dropped, ...drafts } = this.state.drafts
    this.set({ drafts })
  }

  setFilter(filter: RunFilter): void {
    this.set({ filter })
  }

  showPane(pane: 'list' | 'detail'): void {
    if (this.state.pane !== pane) this.set({ pane })
  }

  finishOnboarding(done: boolean): void {
    preference.saveOnboarding(done ? 'done' : 'skipped')
    this.set({ onboarding: done ? 'done' : 'skipped' })
  }

  setFollowLog(value: boolean): void {
    preference.saveFollowLog(value)
    this.set({ followLog: value })
  }

  setDeploy(name: string, deploy: DeployMemory | null): void {
    // What is shown of this machine's deploys is the panel's own from now on: the host's record
    // has nothing to add to it, and nothing the user closed comes back from it.
    this.adopted.add(name)
    const { [name]: _old, ...rest } = this.state.deploys
    this.set({ deploys: deploy === null ? rest : { ...rest, [name]: { ...deploy, name } } })
  }

  /**
   * Takes what the host remembers of its deploys, once for each machine. A deploy that a restart
   * of the host cut short, or that did not succeed, is shown until the user closes it — a deploy
   * that went well is not news the next day. A machine the panel deploys to itself, or whose
   * deploy the user closed, is not told of again: not of the same one, nor of an older one.
   */
  adoptDeploys(jobs: readonly DeployJobInfo[], targets: ReadonlyArray<{ name: string }>): void {
    const known = this.state.deploys
    const names = new Set(targets.map((target) => target.name))
    const patch: Record<string, DeployMemory> = {}
    for (const job of jobs) {
      // Newest first, as the host lists them: a machine is told of its latest deploy, once.
      if (!names.has(job.target) || this.adopted.has(job.target) || patch[job.target] !== undefined) continue
      this.adopted.add(job.target)
      if (!job.interrupted && job.ok === true) continue
      patch[job.target] = {
        name: job.target,
        jobId: job.jobId,
        lines: [],
        done: job.done,
        ok: job.ok,
        startedAt: job.startedAt,
        hadService: job.hadService,
        interrupted: job.interrupted,
        verdict: null,
        fromRecord: true,
        checks: 0,
      }
    }
    // A deploy the panel follows itself is not replaced by the record of an earlier one.
    for (const name of Object.keys(patch)) if (known[name] !== undefined) delete patch[name]
    if (Object.keys(patch).length > 0) this.set({ deploys: { ...known, ...patch } })
  }

  /** Asks the server what became of an interrupted deploy; said once, then kept. */
  setDeployVerdict(name: string, verdict: DeployVerdict): void {
    this.patchDeploy(name, { verdict })
  }

  /** Asks the server again what became of a deploy that was cut short (it could not be asked before). */
  recheckDeploy(name: string): void {
    const current = this.state.deploys[name]
    if (current === undefined) return
    this.set({ deploys: { ...this.state.deploys, [name]: { ...current, verdict: null, checks: current.checks + 1 } } })
  }

  patchDeploy(name: string, patch: Partial<DeployMemory>): void {
    const current = this.state.deploys[name]
    if (current === undefined) return
    this.set({ deploys: { ...this.state.deploys, [name]: { ...current, ...patch } } })
  }

  setComposerUi(ui: Partial<PanelState['composerUi']>): void {
    this.set({ composerUi: { ...this.state.composerUi, ...ui } })
  }

  /** The kind of new machine the servers page should open with, once. */
  takeServerIntent(): 'local' | 'ssh' | null {
    const intent = this.state.serverIntent
    if (intent !== null) this.set({ serverIntent: null })
    return intent
  }

  /** Opens the registration form on a machine (kept as it was left when it is open already). */
  openRegistration(target: string): void {
    if (this.state.registration !== null) return
    this.set({ registration: { draft: emptyRegistration(target), step: 1, preview: null, replace: false, saved: null } })
  }

  private patchRegistrationForm(patch: Partial<RegistrationForm>): void {
    if (this.state.registration === null) return
    this.set({ registration: { ...this.state.registration, ...patch } })
  }

  patchRegistration(draft: Registration): void {
    if (this.state.registration === null) return
    // Another draft is another question: what the machine said of the old one, and the user's
    // agreement to write over an entry of another draft, are not about it.
    this.set({ registration: { draft, step: this.state.registration.step, preview: null, replace: false, saved: null } })
  }

  setRegistrationStep(step: number): void {
    this.patchRegistrationForm({ step })
  }

  setRegistrationPreview(preview: RegistrationForm['preview']): void {
    this.patchRegistrationForm({ preview })
  }

  setRegistrationReplace(replace: boolean): void {
    this.patchRegistrationForm({ replace })
  }

  setRegistrationSaved(saved: EntryRegistrationView): void {
    this.patchRegistrationForm({ saved })
  }

  closeRegistration(): void {
    // The draft stays in the file's own right no longer: closing the form is finishing with it.
    this.set({ registration: null })
  }

  /** What a save of a task became on each machine, so that a failed sync stays findable. */
  setSyncReport(taskId: string, report: SyncReport | null): void {
    const { [taskId]: _old, ...rest } = this.state.syncReports
    this.set({ syncReports: report === null ? rest : { ...rest, [taskId]: report } })
  }
}
