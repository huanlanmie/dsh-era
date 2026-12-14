import type { EntrySummary } from '../wire.ts';
/** The entry the first-run guide runs: the official unit tests of the search core. No model, no data. */
export declare const SELF_TEST = "official-futs-test";
/** Run IDs are local to one service. Keep the pair in both the menu and saved selection. */
export declare function runKey(target: string, runId: string): string;
/** The two parts of a run key, or null for anything else. */
export declare function splitKey(key: string | null | undefined): {
    target: string;
    runId: string;
} | null;
export declare function resolveRun(key: string, runs: {
    target: string;
    run_id: string;
}[]): {
    target: string;
    runId: string;
} | null;
/** What a new experiment runs: an original project (`entry:<id>`) or a task of the plugin's own (`task:<id>`). */
export type ProjectChoice = {
    kind: 'entry';
    id: string;
} | {
    kind: 'task';
    id: string;
};
export declare const ofEntry: (entry: Pick<EntrySummary, "entry_id">) => string;
export declare const ofTask: (task: {
    id: string;
}) => string;
export declare function parseChoice(choice: string): ProjectChoice | null;
export declare function defaultEntry(entries: EntrySummary[]): string;
