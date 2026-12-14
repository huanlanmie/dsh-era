/**
 * The v2 task definition as the wizard edits it. The dashboard works on plain JSON and the
 * service writes `task.yaml` from it: the browser bundle carries no YAML parser.
 *
 * A task is four things (see `docs/protocol.md`): the problem the model is shown, the file a
 * candidate replaces, how a candidate runs (template) and how it is scored (evaluator kind).
 */
import type { TaskSpecJson } from '../wire.ts';
export type TemplateName = 'python_function' | 'script' | 'trainer' | 'notebook';
export type EvaluatorKind = 'metrics_json' | 'stdout_json' | 'script';
export type InputSource = 'task' | 'data' | 'server';
export type Direction = 'max' | 'min';
export type GuardOp = '<=' | '>=' | '<' | '>' | '==';
export interface InputRow {
    name: string;
    source: InputSource;
    path: string;
}
export interface EnvRow {
    key: string;
    value: string;
}
export interface MetricRow {
    name: string;
    label: string;
    unit: string;
    direction: Direction;
    primary: boolean;
}
export interface GuardRow {
    metric: string;
    op: GuardOp;
    value: string;
    label: string;
    locked: boolean;
}
export interface Wizard {
    id: string;
    title: string;
    summary: string;
    archived: boolean;
    description: string;
    template: TemplateName;
    editable: string;
    initial: string;
    entryPoint: string;
    /** What the function returns (template python_function). */
    functionReturns: 'predictions' | 'metrics' | 'none';
    className: string;
    launcher: string;
    launcherCode: string;
    epochs: string;
    notebookFile: string;
    cellTag: string;
    inputs: InputRow[];
    prepare: string;
    command: string;
    cwd: 'candidate' | 'task';
    env: EnvRow[];
    python: string;
    timeout: string;
    retries: string;
    seed: string;
    metrics: MetricRow[];
    guards: GuardRow[];
    evaluatorKind: EvaluatorKind;
    evaluatorScript: string;
    evaluatorCode: string;
    evaluatorCommand: string;
    metricsFile: string;
    evaluatorVersion: string;
    evaluatorConfig: string;
    iterations: string;
    cPuct: string;
    /** Every other file of the task (data, research materials, helper modules), re-sent unchanged. */
    extraFiles: Record<string, string>;
}
/** How a candidate runs. What each is called is the panel's to say (`tpl_<id>` in its texts). */
export declare const TEMPLATES: ReadonlyArray<{
    id: TemplateName;
}>;
/** How a candidate is scored. What each is called is the panel's to say (`ev_<id>`). */
export declare const EVALUATORS: ReadonlyArray<{
    id: EvaluatorKind;
}>;
export declare const ID_PATTERN: RegExp;
export declare const METRIC_PATTERN: RegExp;
export declare const NAME_PATTERN: RegExp;
/** Input names the engine fills in itself; a task input must not shadow them. */
export declare const RESERVED_INPUTS: ReadonlySet<string>;
export declare const PROBLEM_FILE = "problem.md";
/** A default launcher of the trainer template: a task author edits it to fit the training. */
export declare const DEFAULT_LAUNCHER = "\"\"\"Launcher of this task: drives whatever class the candidate defines.\n\nThe engine starts it with standard flags (see era_runner.engine.runtime.parse_flags).\n\"\"\"\nfrom era_runner.engine import runtime\n\n\ndef main():\n    args = runtime.parse_flags()\n    candidate = args.load_class()()\n    epochs = args.epochs or 1\n\n    def report(epoch, **metrics):\n        runtime.report_progress(epoch=epoch, epochs=epochs, **metrics)\n\n    candidate.fit(report)\n    runtime.write_metrics({\"score\": 0.0})\n\n\nif __name__ == \"__main__\":\n    main()\n";
/** A default evaluator script: reads the candidate's output and prints one JSON line. */
export declare const DEFAULT_EVALUATOR = "\"\"\"Evaluator of this task: prints one JSON object of metrics (the engine reads nothing else).\"\"\"\nfrom era_runner.engine import runtime\n\nargs = runtime.parse_evaluator_flags()\nconfig = runtime.evaluator_config()\n# predictions = (args.out / \"predictions.npy\") ... targets = (args.data / \"targets.npy\") ...\nruntime.write_metrics({\"score\": 0.0})\n";
export declare function emptyWizard(template?: TemplateName): Wizard;
/** The template-specific parts change when the template changes; what was typed elsewhere stays. */
export declare function withTemplate(current: Wizard, template: TemplateName): Wizard;
export declare const initialName: (editable: string) => string;
/** The files of the task as saved: the description, the baseline candidate, the launcher and the
 *  evaluator typed in the wizard, everything that was uploaded. */
export declare function filesOf(wizard: Wizard): Record<string, string>;
/** The definition the service turns into task.yaml. */
export declare function toSpec(wizard: Wizard): TaskSpecJson;
/** A wizard filled from a saved v2 task (its definition and its files). */
export declare function fromSpec(spec: TaskSpecJson, files: Record<string, string>): Wizard;
export type Problem = string;
/** What keeps the wizard from being saved (empty = fine). Keys name the step: `1:`…`5:`. */
export declare function problems(wizard: Wizard): Problem[];
/** The fields of the look-over before a save; each is named by a text key of the panel. */
export type ReviewField = 'taskId' | 'taskTitle' | 'taskDescription' | 'template' | 'editableFile' | 'inputs' | 'command' | 'metricRows' | 'guards2' | 'evaluatorKind' | 'iterations2';
/**
 * What a save is about to store, in a few lines, for the user to look over before it does. Only
 * what was filled in is listed; a field that is empty is left out rather than shown empty.
 */
export declare function reviewOf(wizard: Wizard, primaryMark: string): Array<{
    field: ReviewField;
    text: string;
}>;
