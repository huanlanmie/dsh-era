import type { ReactElement } from 'react';
import type { PageProps } from '../shell.ts';
/**
 * "设置": the general settings of the panel, and — under a heading that says what it is for —
 * how the tasks of the plugin's own generate their candidates. The two are saved separately, so
 * saving one never sends what was typed into the other, and neither is the place to fix the
 * credentials of an original project (those are the project's own).
 */
export declare function SettingsPage(props: PageProps): ReactElement;
