/**
 * "查看部署内容": what a deploy would do to one server, read from the server itself — where it
 * installs, which official source it installs, what service runs there now and what is going on
 * there. Nothing here is guessed: each line comes from the server's defaults, its health report
 * or the local service's report of the official tree, and says so when it has none.
 */
import { type ReactElement } from 'react';
import type { EraApi } from '../api.ts';
import type { Translate } from '../locales.ts';
import { type SshTarget } from '../serverform.ts';
export declare function DeployPreview({ api, t, target, 
/** The official source the deploy installs: the commit the local service reports. */
officialCommit, busy, onDeploy, onClose, }: {
    api: EraApi;
    t: Translate;
    target: SshTarget;
    officialCommit: string | null;
    /** A deploy is going: this one waits. */
    busy: boolean;
    onDeploy: () => void;
    onClose: () => void;
}): ReactElement;
