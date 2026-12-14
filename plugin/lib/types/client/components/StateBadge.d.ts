import type { ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import type { RunPhase } from '../runstate.ts';
/** How a run is doing, in a word and a colour. Never only a colour: the word says the same. */
export declare function StateBadge({ phase, t, compact }: {
    phase: RunPhase;
    t: Translate;
    compact?: boolean;
}): ReactElement;
