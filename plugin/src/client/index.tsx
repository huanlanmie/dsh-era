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
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { IconGaugeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ReactNode } from 'react'
import { EraPanel } from './EraPanel.tsx'
import { en, zh, type EraLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Dashboard copy of the ERA plugin. */
    'dsh-era': EraLocaleKey
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'dsh-era'

/** The id shared by the sidebar entry and the main panel it opens. */
export const PANEL_ID = 'era' as MainPanelId

export const inject = ['slots', 'locale', 'layout']

/** The sidebar's ERA entry icon; the sidebar owns the button, label and selected state around it. */
function EraPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconGaugeOutlineRegular size={size} />
}

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'dsh-era: zh dictionary')
  ctx.effect(() => ctx.locale.register(NS, 'en', en), 'dsh-era: en dictionary')
  const t = ctx.locale.bind(NS)

  ctx.effect(
    () =>
      ctx.slots.inject('main', function* () {
        yield ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ t }) }, EraPanel)
      }),
    'dsh-era: main panel',
  )
  ctx.effect(
    () =>
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 60, label: () => t('panel'), locale: NS },
          EraPanelIcon,
        ),
      ),
    'dsh-era: sidebar entry',
  )
}
