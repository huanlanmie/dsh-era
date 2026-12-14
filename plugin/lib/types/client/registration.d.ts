/**
 * The registration form's rules: what a project entry is built from, what keeps the form from
 * going on, and where the service's word about a draft leads back to. Pure functions (no React,
 * no DOM), so they are tested without rendering the form.
 *
 * Registering a project and starting an experiment are two different things. The form builds a
 * descriptor — where the project lies, what starts it, which inputs it takes and where it writes —
 * and the machine the project lives on does the rest: it reads the files, computes their digests
 * (the entry's version) and says whether the entry would be ready there. Nothing of the project
 * is run on the way.
 *
 * The rules of a descriptor itself live in one place, the service's model; what is checked here
 * is what the form can see before the machine is asked.
 */
import type { EntryRegistrationBody, EntryRegistrationView } from '../wire.ts';
export type InputType = 'text' | 'int' | 'number' | 'choice' | 'flag' | 'file';
export type InputChannel = 'argv' | 'stdin' | 'file';
export interface RegInput {
    /** `^[a-z][a-z0-9_]{0,39}$`: the key a start request names it by. */
    id: string;
    label: string;
    help: string;
    type: InputType;
    /** How the value reaches the entry: a command-line item, its standard input, or a file written for it. */
    channel: InputChannel;
    /** The argv item put before the value. */
    flag: string;
    /** A `file` channel: the file the text is written to, relative to the entry's working folder. */
    target: string;
    required: boolean;
    /** A hint only: the entry's own default, never sent unless the user types it. */
    default: string;
    /** A choice's values, one per line. */
    choices: string;
}
export interface RegMetric {
    id: string;
    label: string;
    direction: 'max' | 'min';
    unit: string;
    /** A JSON file of the results, relative to the results folder. */
    file: string;
    /** A JSON pointer into that file; a segment may be `*`. */
    pointer: string;
    aggregate: '' | 'max' | 'min' | 'mean' | 'each';
}
export interface Registration {
    /** The machine the project lives on and its descriptor is saved on. */
    target: string;
    entryId: string;
    title: string;
    summary: string;
    /** What the source is called in the list (a repository, a group). */
    sourceLabel: string;
    /** The project folder, on the machine. */
    root: string;
    /** The file that starts it, on the machine. */
    startFile: string;
    runner: 'service-python' | 'own-python' | 'command';
    /** `own-python`: the interpreter's path on the machine; `command`: a name on its PATH. */
    runnerPath: string;
    /** Fixed arguments, one per line: each line is one argv item, never a shell line. */
    args: string;
    /** The folder the entry runs in, relative to the project folder. */
    cwd: string;
    /** The files whose digests make up the entry's version, one per line (the start file always is one). */
    versionFiles: string;
    prompt: 'builtin' | 'none' | 'input';
    /** The id of the input that carries the problem text, when `prompt` is `input`. */
    promptInput: string;
    inputs: RegInput[];
    /** `run`: the folder the service prepares for each run; `own`: where the project itself writes. */
    outputs: 'run' | 'own';
    /** The argv item that hands the entry its results folder; '': the entry is not told. */
    outFlag: string;
    /** `own`: where the entry writes, absolute or with placeholders. */
    outputsRoot: string;
    successCode: string;
    /** Files that must exist for a run to count as a success, one glob per line. */
    successFiles: string;
    metrics: RegMetric[];
    credential: 'none' | 'env' | 'file';
    /** A variable's name, or a file's path — never what it holds. */
    credentialName: string;
    credentialLabel: string;
    /** Python modules that must be importable on the machine, separated by commas. */
    modules: string;
    /** Environment variables that must be set on the machine, separated by commas. */
    envs: string;
}
export declare const REGISTRATION_STEPS: readonly ["regStep1", "regStep2", "regStep3", "regStep4", "regStep5"];
export declare const emptyInput: () => RegInput;
export declare const emptyMetric: () => RegMetric;
export declare function emptyRegistration(target: string): Registration;
/** The paths of a draft that belong to the machine it is on: another machine means other paths. */
export declare function withTarget(draft: Registration, target: string): Registration;
/**
 * `path` written relative to `root`, with `/` between its folders; null when it is not inside
 * `root`. On a Windows machine two spellings of one folder differ in case and separators.
 */
export declare function relativeInside(root: string, path: string): string | null;
/** The folder an entry runs in, as the machine spells it: the project folder and the working folder inside it. */
export declare function workingFolder(root: string, cwd: string): string;
/** The files whose digests make up the entry's version: the start file and the ones named. */
export declare function versionFiles(draft: Registration): string[];
/** The descriptor the form builds, typed as far as the form is concerned; the service judges the rest. */
export interface BuiltDescriptor {
    schema_version: number;
    entry_id: string;
    title: string;
    summary: string;
    kind: 'script';
    source: {
        kind: 'project';
        label: string;
        files?: Record<string, string>;
    };
    root: string;
    launch: {
        command: string[];
        cwd: string;
        workspace: 'inplace';
    };
    inputs: Record<string, unknown>[];
    prompt: {
        channel: string;
        input?: string;
    };
    outputs: {
        root: string;
    };
    success: {
        exit_code: number;
        files: string[];
    };
    artifacts: never[];
    dependencies?: Array<{
        kind: string;
        label: string;
        name: string;
    }>;
    credential?: {
        kind: 'env' | 'file';
        label: string;
        name?: string;
        path?: string;
    };
    metrics?: Array<Record<string, unknown>>;
    [key: string]: unknown;
}
/** The descriptor the form builds, as the service will judge and save it. */
export declare function toDescriptor(draft: Registration): BuiltDescriptor;
/** What is sent for a check or a save: the descriptor and the files whose digests become its version. */
export declare function registrationBody(draft: Registration, replace?: boolean): EntryRegistrationBody;
/** What the form filled in, as one text: changed when anything the machine is asked about changed. */
export declare const draftStamp: (draft: Registration) => string;
/** What keeps the form from going on, as `step:key` (an input's as `3:inputs.2.flag`), in the order the user meets it. */
export declare function problems(draft: Registration): string[];
/** The problems of one step. */
export declare const stepProblems: (draft: Registration, step: number) => string[];
/** The id of the field a problem is about, so that it is focused and fixed where it is. */
export declare const fieldId: (problem: string) => string;
/**
 * The step a field of the service's word leads back to. The service names a field of the
 * descriptor (`inputs.2.flag`, `launch.cwd`, `root`); the form opens on the step that asks for it.
 */
export declare function stepOfField(field: string): number;
/** What a machine's service says of registering a project from the dashboard. */
export declare function registrationSupport(machine: {
    health: {
        capabilities?: string[];
    } | null;
} | null | undefined, needsUpgrade: boolean): 'yes' | 'no' | 'unknown';
/** Whether a check said the draft can be saved as it is: nothing wrong, and nothing in its place that was not agreed to. */
export declare function canSave(view: EntryRegistrationView | null, replace: boolean): boolean;
/** The service's word about a preview, in the order the form shows it: what stops it first, then what it would be. */
export declare function previewProblems(view: EntryRegistrationView | null): Array<{
    step: number;
    field: string;
    message: string;
}>;
