import type { ReactElement } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { RunSummary } from '../../wire.ts';
import { type RunView } from '../../viewmodel.ts';
interface Props {
    run: RunSummary | null;
    view: RunView;
    direction: 'max' | 'min';
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
export declare function Kpis({ run, view, direction, t }: Props): ReactElement;
export {};
