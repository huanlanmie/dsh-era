/**
 * What the panel remembers while it is open, whichever page last held it. A page is unmounted
 * when the user leaves its tab; what must survive that — a form half filled in, the machine a
 * deploy goes to, where "back" leads — lives here.
 *
 * Only navigation and harmless preferences are persisted (preference.ts). A draft holds what the
 * user typed for a project, so it lasts this session and no longer.
 */
import type { EraTab } from './shell.ts';
import { type ExperimentDraft } from './draft.ts';
import { type Onboarding } from './preference.ts';
import { type Registration } from './registration.ts';
import type { RunSource } from './reuse.ts';
import type { RunFilter } from './runlist.ts';
import type { DeployVerdict } from './serverform.ts';
import type { SyncReport } from './tasksync.ts';
import type { DeployJobInfo, EntryRegistrationView } from '../wire.ts';
/** How the new-experiment page opens. */
export interface ComposeRequest {
    /** The machine to start on; the one used last, else the default, when omitted. */
    target?: string;
    /** `entry:<id>` or `task:<id>`; the page keeps whatever it had when omitted. */
    project?: string;
    /** Fill the page from this run ("用此配置新建"). Applied once, on the page it is opened for. */
    fromRun?: RunSource;
}
/** A deploy as the panel saw it last: the job lives in the host, this is what was read of it. */
export interface DeployMemory {
    /** The machine the service is deployed to. */
    name: string;
    jobId: string;
    lines: string[];
    done: boolean;
    ok: boolean | null;
    startedAt: number;
    /** Whether the server had a service when the deploy began: what a failure may have put back. */
    hadService: boolean;
    /** A restart of the host cut the deploy short: how it ended is not known here. */
    interrupted: boolean;
    /** What became of an interrupted deploy, once the server was asked what is true now. */
    verdict: DeployVerdict | null;
    /** Read from the host's own record (after a restart): its log is still to be read. */
    fromRecord: boolean;
    /** How many times the server was asked what became of a deploy that was cut short. */
    checks: number;
}
/** The registration form as it was left: the draft, the step, and what the machine said of it. */
export interface RegistrationForm {
    draft: Registration;
    step: number;
    /** The machine's word about a draft, nothing written; `of` is the draft it is about. */
    preview: {
        of: string;
        view: EntryRegistrationView;
    } | null;
    /** The user agreed to write over an entry of that id. */
    replace: boolean;
    /** The entry as the machine lists it since the save; null until then. */
    saved: EntryRegistrationView | null;
}
export interface PanelState {
    tab: EraTab;
    /** The new-experiment page is open with this starting point (null: it is closed). */
    compose: ComposeRequest | null;
    drafts: Readonly<Record<string, ExperimentDraft>>;
    filter: RunFilter;
    /** On a narrow panel one of the two is shown at a time. */
    pane: 'list' | 'detail';
    /** null: the first-run guide has neither been done nor skipped. */
    onboarding: Onboarding | null;
    /** Whether a running log follows its newest output. */
    followLog: boolean;
    deploys: Readonly<Record<string, DeployMemory>>;
    /** The servers page opens with the form of a new machine of this kind. */
    serverIntent: 'local' | 'ssh' | null;
    /** The machine being added was asked for from somewhere (a draft, the guide): once it is saved, go back there with it. */
    useAfterSave: boolean;
    /** What the new-experiment page had expanded, and the field to focus when it is shown again. */
    composerUi: {
        focus: string | null;
        expanded: Readonly<Record<string, boolean>>;
    };
    /** The machine and project the new-experiment page was last on. */
    composerLast: {
        target: string;
        project: string;
    } | null;
    /** The machine whose projects the projects page shows. */
    projectsMachine: string | null;
    /** The project the projects page opens with its conditions shown. */
    focusProject: string | null;
    /** The registration form as it was left (null: the form is closed). */
    registration: RegistrationForm | null;
    /** What the last save of each task became on each machine: a sync that failed stays findable. */
    syncReports: Readonly<Record<string, SyncReport>>;
}
export declare class PanelMemory {
    private state;
    private readonly listeners;
    constructor();
    /** The machines whose deploys the panel knows first-hand: the host's record is not asked about them again. */
    private readonly adopted;
    get: () => PanelState;
    subscribe: (listener: () => void) => (() => void);
    private set;
    openTab(tab: EraTab): void;
    openCompose(request?: ComposeRequest): void;
    /** Changes how the open new-experiment page starts (the machine or the project picked on it). */
    patchCompose(patch: Partial<ComposeRequest>): void;
    setComposerLast(last: {
        target: string;
        project: string;
    }): void;
    setProjectsMachine(name: string | null): void;
    /** Asks the projects page to open with one project's conditions shown. */
    setFocusProject(entryId: string): void;
    /** The project to open on, once. */
    takeFocusProject(): string | null;
    closeCompose(): void;
    /** Asks the servers page for a new machine; once it is saved, the user goes back to what asked for it. */
    addMachine(kind: 'local' | 'ssh'): void;
    machineSaved(name: string | null): void;
    putDraft(draft: ExperimentDraft): void;
    /** The draft for a machine, a project and its version; null when nothing was filled in. */
    draft(target: string, project: string, version: string): ExperimentDraft | null;
    dropDraft(target: string, project: string, version: string): void;
    setFilter(filter: RunFilter): void;
    showPane(pane: 'list' | 'detail'): void;
    finishOnboarding(done: boolean): void;
    setFollowLog(value: boolean): void;
    setDeploy(name: string, deploy: DeployMemory | null): void;
    /**
     * Takes what the host remembers of its deploys, once for each machine. A deploy that a restart
     * of the host cut short, or that did not succeed, is shown until the user closes it — a deploy
     * that went well is not news the next day. A machine the panel deploys to itself, or whose
     * deploy the user closed, is not told of again: not of the same one, nor of an older one.
     */
    adoptDeploys(jobs: readonly DeployJobInfo[], targets: ReadonlyArray<{
        name: string;
    }>): void;
    /** Asks the server what became of an interrupted deploy; said once, then kept. */
    setDeployVerdict(name: string, verdict: DeployVerdict): void;
    /** Asks the server again what became of a deploy that was cut short (it could not be asked before). */
    recheckDeploy(name: string): void;
    patchDeploy(name: string, patch: Partial<DeployMemory>): void;
    setComposerUi(ui: Partial<PanelState['composerUi']>): void;
    /** The kind of new machine the servers page should open with, once. */
    takeServerIntent(): 'local' | 'ssh' | null;
    /** Opens the registration form on a machine (kept as it was left when it is open already). */
    openRegistration(target: string): void;
    private patchRegistrationForm;
    patchRegistration(draft: Registration): void;
    setRegistrationStep(step: number): void;
    setRegistrationPreview(preview: RegistrationForm['preview']): void;
    setRegistrationReplace(replace: boolean): void;
    setRegistrationSaved(saved: EntryRegistrationView): void;
    closeRegistration(): void;
    /** What a save of a task became on each machine, so that a failed sync stays findable. */
    setSyncReport(taskId: string, report: SyncReport | null): void;
}
