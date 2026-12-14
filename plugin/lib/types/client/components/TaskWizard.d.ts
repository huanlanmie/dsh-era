import { type ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import { type Wizard } from '../taskspec.ts';
export interface TaskWizardProps {
    t: Translate;
    wizard: Wizard;
    onChange: (next: Wizard) => void;
    step: number;
    onStep: (step: number) => void;
    /** The steps with something to fix, as `3:launcher`. */
    problems: string[];
    /** Whether this step was tried (to leave it, or to save): its problems are said under their fields then, and not before. */
    showProblems: boolean;
    /** The field that gets the focus — the first one with something to fix; null for none. */
    focusKey: string | null;
    onFocused: () => void;
    /** A new task gets its ID here; an existing one keeps its folder. */
    isNew: boolean;
    /** The server the task is meant for; its folders can be browsed for inputs and interpreters. */
    server?: string;
}
export declare const STEP_LABELS: readonly ["step1", "step2", "step3", "step4", "step5"];
/** The id of the field a problem is about, so that it is focused and fixed where it is. */
export declare const problemField: (step: number, key: string) => string;
/**
 * The five steps of the task form. Everything it shows lives in the `wizard` object. Each step
 * asks first for what every task needs; what only some tasks do (environment variables, seeds,
 * the evaluator's own settings) waits folded under "高级参数".
 */
export declare function TaskWizard({ t, wizard: w, onChange, step, onStep, problems, showProblems, focusKey, onFocused, isNew, server }: TaskWizardProps): ReactElement;
