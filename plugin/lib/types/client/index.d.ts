/**
 * dsh-era — browser half entry.
 *
 * The dashboard is a global panel: it belongs to the profile, not to a session (D6). It occupies
 * the root-scoped `main` keyed slot under PANEL_ID, and the sidebar's panel list gets an entry
 * with the same id that selects it — the same shape as the official Plugins page
 * (`packages/client/ui-plugin-manager/src/client/index.ts` of the pinned DSH version).
 *
 * `inject` lists client-kernel SERVICE names (not package names; those go to `dsh.client.inject`
 * in package.json).
 */
import type { Context } from '@deepseek-ai/cordis';
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client';
import { type EraLocaleKey } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        /** Dashboard copy of the ERA plugin. */
        'dsh-era': EraLocaleKey;
    }
}
/** Dictionary namespace owned by this plugin. */
export declare const NS = "dsh-era";
/** The id shared by the sidebar entry and the main panel it opens. */
export declare const PANEL_ID: MainPanelId;
export declare const inject: string[];
export declare function apply(ctx: Context): void;
