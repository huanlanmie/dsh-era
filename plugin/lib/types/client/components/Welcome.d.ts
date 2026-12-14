import type { ReactElement } from 'react';
import type { TargetStatus } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import type { SelfTestState } from '../onboarding.ts';
interface Props {
    state: SelfTestState;
    /** The machine the self-test would run on (null when none is configured). */
    machine: TargetStatus | null;
    /** Where the local service is started from, when the machine is this one. */
    launcher: string;
    /** When the machines were last asked how they are. */
    checkedAt: number;
    busy: boolean;
    onStart: () => void;
    onProjects: () => void;
    onServers: (kind: 'local' | 'ssh') => void;
    onRecheck: () => void;
    t: Translate;
}
/**
 * What a first-time user sees: one thing to do (run the official self-test), what the three
 * checks behind its button found, and where to go instead. The button follows the checks: it
 * is only "run the self-test" when that can succeed, and names the first thing to fix otherwise.
 */
export declare function Welcome({ state, machine, launcher, checkedAt, busy, onStart, onProjects, onServers, onRecheck, t }: Props): ReactElement;
export {};
