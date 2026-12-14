/**
 * The form that adds or changes a machine. It opens on one question — where — and each kind of
 * place asks only for what applies to it: a first SSH server for a name, a host and a login; its
 * ports, extra arguments and folders wait under "高级设置".
 *
 * A connection test says something about exactly what was tested. Change the host or the login
 * and the report is no longer shown as if it were about the form as it stands. The first time a
 * server is met its fingerprint is shown whole, with one action — to trust it and test again.
 * There is no box to tick, so there is no ticked box whose result can differ from the button's.
 */
import { type ReactElement } from 'react';
import type { EraApi } from '../api.ts';
import type { TargetConfig, TargetKind } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import { type SshTarget } from '../serverform.ts';
export declare const KINDS: ReadonlyArray<{
    id: TargetKind;
    label: 'kind_local' | 'kind_ssh' | 'kind_url';
    help: 'kindHelp_local' | 'kindHelp_ssh' | 'kindHelp_url';
}>;
export declare function ServerEditor({ api, t, configs, 
/** The saved server being changed; null for a new one. */
saved, 
/** Whether the saved server has a password (the password itself never reaches the browser). */
hasPassword, kind, 
/** "保存并使用": the page that asked for this machine takes the user back once it is saved. */
useAfterSave, onSaved, onCancel, onPreview, report, }: {
    api: EraApi;
    t: Translate;
    /** Every saved server, to keep this one's name and ports apart from theirs. */
    configs: readonly TargetConfig[];
    saved: TargetConfig | null;
    hasPassword: boolean;
    kind: TargetKind;
    useAfterSave: boolean;
    /** After the host has stored the server; `name` is what it was saved as. */
    onSaved: (name: string) => Promise<void>;
    onCancel: () => void;
    /** Shows what a deploy would do to the saved server. */
    onPreview: (target: SshTarget) => void;
    report: (error: unknown) => void;
}): ReactElement;
