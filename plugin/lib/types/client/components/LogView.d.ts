import { type ReactElement } from 'react';
import type { Translate } from '../locales.ts';
/**
 * The newest output of a running or finished entry. While `follow` is on the log scrolls to
 * what just arrived; the moment the user scrolls up, it stops moving and keeps the reading
 * position, and a button offers to go back to the newest output.
 */
export declare function LogView({ text, follow, onFollow, live, t, testId, }: {
    text: string;
    follow: boolean;
    onFollow: (follow: boolean) => void;
    /** The run is still going, so more output may arrive. */
    live: boolean;
    t: Translate;
    testId?: string;
}): ReactElement;
