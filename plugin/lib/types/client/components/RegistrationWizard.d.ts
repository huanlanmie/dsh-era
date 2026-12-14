/**
 * "登记我的项目": a project of the user's own, registered on a machine in five steps — choose the
 * machine, find the project and what starts it, say which inputs and outputs it takes, look at
 * the source fingerprint, save and verify.
 *
 * Registering a project and starting an experiment are two different things: nothing here runs
 * the project. The machine it lives on reads its files, computes their digests (the entry's
 * version) and says whether the entry would be ready there. What is written is one descriptor,
 * in the folder of that machine's own descriptors, and only when the user asks for it.
 *
 * Like the task form, a step is looked over before the form leaves it and the first field with
 * something to fix gets the focus. What the machine says of a draft leads back to the step that
 * asks for the field it names. The form itself — draft, step, the machine's word — lives in the
 * panel's memory, so leaving the tab and coming back finds it as it was.
 */
import { type ReactElement } from 'react';
import type { EraSettingsView, TargetStatus } from '../../wire.ts';
import { EraApi } from '../api.ts';
import type { Translate } from '../locales.ts';
import type { PanelMemory } from '../memory.ts';
interface Props {
    api: EraApi;
    t: Translate;
    memory: PanelMemory;
    targets: TargetStatus[];
    settings: EraSettingsView | null;
    /** Whether the machine's service predates original entries (as the projects page says). */
    needsUpgrade: (name: string) => boolean;
    /** The entry was saved: the page reads the machine's listing again, so the entry is seen to be on it. */
    onSaved: (target: string) => void;
    /** Opens the new-experiment page for the entry just saved: the other thing, never done by a save. */
    onConfigure: (target: string, entryId: string) => void;
}
export declare function RegistrationWizard({ api, t, memory, targets, settings, needsUpgrade, onSaved, onConfigure }: Props): ReactElement;
export {};
