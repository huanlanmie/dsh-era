import type { ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import { type Wizard } from '../taskspec.ts';
export interface TaskWizardProps {
    t: Translate;
    wizard: Wizard;
    onChange: (next: Wizard) => void;
    step: number;
    onStep: (step: number) => void;
    /** The steps with something to fix, as `3:launcher`; the current step's items are shown. */
    problems: string[];
    /** A new task gets its ID here; an existing one keeps its folder. */
    isNew: boolean;
    /** The server the task is meant for; its folders can be browsed for inputs and interpreters. */
    server?: string;
}
export declare const STEP_LABELS: readonly ["step1", "step2", "step3", "step4", "step5"];
/** The five steps of the task form. Everything it shows lives in the `wizard` object. */
export declare function TaskWizard({ t, wizard: w, onChange, step, onStep, problems, isNew, server }: TaskWizardProps): ReactElement;
