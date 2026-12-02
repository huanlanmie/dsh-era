import type { ReactElement } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EraSettingsView, TargetStatus } from '../wire.ts'
import type { EraLocaleKey, Translate } from './locales.ts'
import { EraApi, describeError } from './api.ts'
import { ExperimentsPage } from './pages/ExperimentsPage.tsx'
import { ModelPage } from './pages/ModelPage.tsx'
import { ServersPage } from './pages/ServersPage.tsx'
import { TasksPage } from './pages/TasksPage.tsx'
import { PathPickerProvider } from './components/PathPicker.tsx'
import styles from './EraPanel.module.css'

export type EraTab = 'experiments' | 'tasks' | 'servers' | 'model'

const TAB_KEY = 'dsh-era:tab'
/** How often the target statuses (online, GPUs, queue) are re-read while the panel is visible. */
const STATUS_EVERY_MS = 15_000

const TABS: ReadonlyArray<{ id: EraTab; label: EraLocaleKey }> = [
  { id: 'experiments', label: 'tab_experiments' },
  { id: 'tasks', label: 'tab_tasks' },
  { id: 'servers', label: 'tab_servers' },
  { id: 'model', label: 'tab_model' },
]

export interface Banner {
  kind: 'error' | 'info'
  text: string
}

/** A run another page asks the experiments page to open. */
export interface RunRef {
  runId: string
  target: string | undefined
}

/** What every page gets from the shell. */
export interface PageProps {
  api: EraApi
  t: Translate
  targets: TargetStatus[]
  settings: EraSettingsView | null
  report: (error: unknown) => void
  notice: (text: string) => void
  /** Re-reads the settings and the target statuses after something changed. */
  reload: (signal?: AbortSignal) => Promise<void>
  openTab: (tab: EraTab) => void
}

function readTab(): EraTab {
  const saved = globalThis.localStorage?.getItem(TAB_KEY)
  return TABS.some((tab) => tab.id === saved) ? (saved as EraTab) : 'experiments'
}

/**
 * The ERA panel: a shell with four pages behind one banner — experiments (the dashboard),
 * tasks, servers and the generator. Settings live in the host half; this shell only holds
 * what the pages share (the settings view, the target statuses) and keeps it current.
 */
export function EraPanel({ t }: { t: Translate }): ReactElement {
  const api = useMemo(() => new EraApi(), [])
  const [tab, setTab] = useState<EraTab>(readTab)
  const [targets, setTargets] = useState<TargetStatus[]>([])
  const [settings, setSettings] = useState<EraSettingsView | null>(null)
  const [banner, setBanner] = useState<Banner | null>(null)
  const [focus, setFocus] = useState<{ ref: RunRef; token: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Every page starts at its top; the panel itself is what scrolls.
  useEffect(() => {
    rootRef.current?.scrollTo({ top: 0 })
  }, [tab])

  const report = useCallback((error: unknown) => setBanner({ kind: 'error', text: describeError(error) }), [])
  const notice = useCallback((text: string) => setBanner({ kind: 'info', text }), [])

  const reload = useCallback(async (signal?: AbortSignal) => {
    const [config, view] = await Promise.all([api.config(signal), api.settings(signal)])
    setTargets(config.targets)
    setSettings(view)
  }, [api])

  // Boot: settings and target statuses; afterwards the statuses alone, at a slow pace.
  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) report(error)
    })
    const timer = setInterval(() => {
      if (globalThis.document?.hidden || settings === null) return
      // A poll that fails keeps the last known statuses; the boot error was already reported.
      void api.config().then((config) => setTargets(config.targets), () => undefined)
    }, STATUS_EVERY_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [api, reload, report, settings === null])

  useEffect(() => {
    globalThis.localStorage?.setItem(TAB_KEY, tab)
  }, [tab])

  // A notice belongs to the page it was raised on.
  const openTab = useCallback((next: EraTab) => {
    setBanner(null)
    setTab(next)
  }, [])
  const openRun = useCallback((ref: RunRef) => {
    setFocus((current) => ({ ref, token: (current?.token ?? 0) + 1 }))
    setTab('experiments')
  }, [])

  const page = { api, t, targets, settings, report, notice, reload, openTab }
  const props = settings === null ? null : page

  return (
    <div ref={rootRef} className={styles.root} data-testid="era-panel">
      {/* Stays in view while the panel scrolls, so the tabs are always reachable. */}
      <div className={styles.pinned}>
        <header className={styles.header}>
          <div>
            <h2 className={styles.title}>{t('title')}</h2>
            <div className={styles.muted}>{t('subtitle')}</div>
          </div>
          <div className={styles.headerSide}>
            {targets.map((target) => (
              <span key={target.name} className={styles.targetChip} title={`${t('target')} · ${target.name}${target.detail ? ` — ${target.detail}` : ''}`}>
                <span className={`${styles.dot} ${target.online ? styles.dotOk : styles.dotError}`} aria-hidden="true" />
                {target.name}
              </span>
            ))}
          </div>
        </header>

        <nav className={styles.tabs} role="tablist" aria-label={t('navigation')}>
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
              onClick={() => openTab(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </nav>
      </div>

      {banner && (
        <div className={`${styles.banner} ${banner.kind === 'error' ? styles.bannerError : styles.bannerInfo}`} role="status">
          {banner.text}
          <button type="button" className={styles.link} onClick={() => setBanner(null)} aria-label={t('dismiss')}>
            ✕
          </button>
        </div>
      )}

      {/* One directory picker dialog serves every path field of every page. */}
      <PathPickerProvider api={api} t={t} targets={targets}>
        {!props && !banner && <div className={styles.muted}>{t('loading')}</div>}
        {props && tab === 'experiments' && <ExperimentsPage {...props} focus={focus} />}
        {props && tab === 'tasks' && <TasksPage {...props} onOpenRun={openRun} />}
        {props && tab === 'servers' && <ServersPage {...props} />}
        {props && tab === 'model' && <ModelPage {...props} />}
      </PathPickerProvider>
    </div>
  )
}
