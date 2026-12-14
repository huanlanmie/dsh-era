import type { ReactElement } from 'react';
import type { PageProps } from '../shell.ts';
/**
 * How the tasks of the plugin's own protocol get their candidates: a model that rewrites the
 * program, or a fixed sequence of scripts. This is for those tasks only — an original project
 * reads its own model configuration from its own environment, so this is not where a project's
 * credential problem is fixed. Saved on its own: nothing of the general settings is sent with it,
 * and the stored key itself is never sent to the browser.
 */
export declare function ModelPage({ api, t, settings, report, notice, reload }: PageProps): ReactElement | null;
