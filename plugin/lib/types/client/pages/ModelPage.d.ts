import type { ReactElement } from 'react';
import type { PageProps } from '../EraPanel.tsx';
/**
 * The generator settings: which model (if any) writes the candidates, where its key comes
 * from, and the two general switches. Everything is saved through the settings store of the
 * host half and travels with every run; the stored key itself is never sent to the browser.
 */
export declare function ModelPage({ api, t, settings, report, notice, reload }: PageProps): ReactElement;
