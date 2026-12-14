import { type ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import type { Trend } from '../trend.ts';
/** Keep the axes in screen pixels even when DSH resizes the panel independently of the window. */
export declare function MetricChart({ trend, title, t }: {
    trend: Trend;
    title: string;
    t: Translate;
}): ReactElement;
