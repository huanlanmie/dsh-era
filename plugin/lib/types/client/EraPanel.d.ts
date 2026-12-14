import { type ReactElement } from 'react';
import type { Translate } from './locales.ts';
export type { EraTab, PageProps, RunRef } from './shell.ts';
export interface Banner {
    kind: 'error' | 'info';
    text: string;
}
/**
 * The ERA panel: one row of navigation (实验 · 项目与示例 · 服务器 · 设置) above one page.
 * The shell holds what the pages share — the settings, the machines, the runs — and what must
 * outlive a page: what the user was doing, where "back" goes, a deploy in progress. How the
 * machines are doing is a question for the servers page, so the header says nothing about it;
 * it offers the current page's main action and a theme switch scoped to this panel.
 */
export declare function EraPanel({ t }: {
    t: Translate;
}): ReactElement;
