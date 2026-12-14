import type { ReactElement } from 'react';
import type { PageProps } from '../shell.ts';
/**
 * The "实验" place: the new-experiment page while one is being prepared, else the desk. Which
 * of the two is chosen here, before any other hook runs: opening or closing the page must not
 * change how many hooks a component calls (React stops rendering the whole slot on that).
 */
export declare function ExperimentsPage(props: PageProps): ReactElement;
