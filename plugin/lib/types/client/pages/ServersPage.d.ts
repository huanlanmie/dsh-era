import type { ReactElement } from 'react';
import type { TargetConfig, TargetKind } from '../../wire.ts';
import type { PageProps } from '../EraPanel.tsx';
export type DraftProblem = 'nameRequired' | 'nameDuplicate' | 'sshHostRequired' | 'addressInvalid';
/** A fresh draft of a given kind, with ports no existing target uses. */
export declare function newTarget(kind: TargetKind, existing: readonly TargetConfig[]): TargetConfig;
/** Splits extra ssh arguments on whitespace (quotes are not interpreted: none are needed here). */
export declare function splitArgs(text: string): string[];
/** The problem with the way a draft is reached (needed to test it), or null. */
export declare function addressProblem(draft: TargetConfig): 'sshHostRequired' | 'addressInvalid' | null;
/** The problem that keeps a draft from being saved, or null. */
export declare function draftProblem(draft: TargetConfig, others: readonly TargetConfig[]): DraftProblem | null;
/**
 * The execution servers: what is configured, whether it is reachable right now, what it has
 * (GPUs, queue, version), and the buttons that change any of it — all through the settings
 * store of the host half, so nothing here needs a restart.
 */
export declare function ServersPage({ api, t, targets, settings, report, notice, reload }: PageProps): ReactElement;
