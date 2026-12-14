/**
 * The "服务器" place: every machine ERA can run on, each with what is true of it right now and
 * the actions that change any of it — all through the settings store of the host half, so nothing
 * here needs a restart.
 *
 * Three things are told apart, each shown where it bears on a decision:
 *   - the list says whether the machine's service answers, and when that was last learned;
 *   - the source line says whether the official tree on that machine is the one it must be;
 *   - whether a project can start there is the project's own row, on the projects page.
 * A service that answers is not a machine where everything is ready.
 *
 * A deploy is followed here whichever page is shown (the panel remembers it), so leaving and
 * coming back finds it still going — and nobody starts a second one by clicking again.
 */
import { type ReactElement } from 'react';
import type { TargetConfig } from '../../wire.ts';
import type { PageProps } from '../shell.ts';
/** The address line of a server: where its service is reached from this machine. */
export declare function addressOf(target: TargetConfig): string;
export declare function ServersPage({ api, t, targets, settings, report, notice, reload, memory, runs }: PageProps): ReactElement;
