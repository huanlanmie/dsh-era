import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { EraSettingsView, TargetStatus } from '../wire.ts'
import { describeError, EraApi } from './api.ts'
import { Icon, type IconName } from './components/Icon.tsx'
import { preference } from './preference.ts'
import { DeployWatcher } from './components/DeployWatcher.tsx'
import { PageBoundary } from './components/PageBoundary.tsx'
import { PathPickerProvider } from './components/PathPicker.tsx'
import { tabListKeys, usePolling, useStore } from './hooks.ts'
import type { EraLocaleKey, Translate } from './locales.ts'
import { PanelMemory } from './memory.ts'
import { showGuide } from './onboarding.ts'
import { ExperimentsPage } from './pages/ExperimentsPage.tsx'
import { ProjectsPage } from './pages/ProjectsPage.tsx'
import { ServersPage } from './pages/ServersPage.tsx'
import { SettingsPage } from './pages/SettingsPage.tsx'
import { RunStore } from './runstore.ts'
import type { EraTab, PageProps } from './shell.ts'
import styles from './EraPanel.module.css'

export type { EraTab, PageProps, RunRef } from './shell.ts'

export interface Banner {
  kind: 'error' | 'info'
  text: string
}

/** How often the target statuses (online, GPUs, queue) are re-read while the panel is visible. */
const STATUS_EVERY_MS = 15_000
const DEFAULT_POLL_MS = 3000

const TABS: ReadonlyArray<{ id: EraTab; label: EraLocaleKey; icon: IconName }> = [
  { id: 'experiments', label: 'tab_experiments', icon: 'FlaskConical' },
  { id: 'projects', label: 'tab_projects', icon: 'Layers' },
  { id: 'servers', label: 'tab_servers', icon: 'Server' },
  { id: 'settings', label: 'tab_settings', icon: 'Settings' },
]

/**
 * The ERA panel: one row of navigation (实验 · 项目与示例 · 服务器 · 设置) above one page.
 * The shell holds what the pages share — the settings, the machines, the runs — and what must
 * outlive a page: what the user was doing, where "back" goes, a deploy in progress. How the
 * machines are doing is a question for the servers page, so the header says nothing about it;
 * it offers the current page's main action and a theme switch scoped to this panel.
 */
export function EraPanel({ t }: { t: Translate }): ReactElement {
  const root = useRef<HTMLDivElement>(null)
  const [appearance, setAppearance] = useState(preference.appearance)
  const toggleTheme = (): void => {
    if (!root.current) return
    const next = getComputedStyle(root.current).colorScheme === 'dark' ? 'light' : 'dark'
    preference.saveAppearance(next)
    setAppearance(next)
  }
  const api = useMemo(() => new EraApi(), [])
  const memory = useMemo(() => new PanelMemory(), [])
  const [targets, setTargets] = useState<TargetStatus[]>([])
  const [settings, setSettings] = useState<EraSettingsView | null>(null)
  const [banner, setBanner] = useState<Banner | null>(null)
  const [booting, setBooting] = useState(true)

  const report = useCallback((error: unknown): void => setBanner({ kind: 'error', text: describeError(error) }), [])
  const notice = useCallback((text: string): void => setBanner({ kind: 'info', text }), [])
  const runs = useMemo(() => new RunStore(api, { report }), [api, report])
  const panel = useStore(memory)
  const snapshot = useStore(runs)
  const { tab } = panel

  // A run created from here opens on its own page, even on a narrow panel.
  useEffect(() => runs.onRunCreated(() => memory.showPane('detail')), [runs, memory])

  const reload = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      const [config, view] = await Promise.all([api.config(signal), api.settings(signal)])
      setTargets(config.targets)
      setSettings(view)
      setBooting(false)
      // What the host remembers of deploys from before a restart of it: said once the machines are known.
      memory.adoptDeploys(config.deploys ?? [], config.targets)
      runs.setTargets(config.targets)
    },
    [api, runs, memory],
  )

  // Boot: settings and target statuses; afterwards the statuses alone, at a slow pace. The runs
  // of every machine are read once the machines are known, and again whenever a machine appears.
  const known = useRef<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const refreshRuns = (): void => {
      const names = runs.get().targets.map((target) => target.name).join('\n')
      if (names === known.current) return
      known.current = names
      void runs.refreshAll().catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) report(error)
      })
    }
    void reload(controller.signal)
      .then(refreshRuns)
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) report(error)
      })
    const timer = setInterval(() => {
      if (globalThis.document?.hidden) return
      // A poll that fails keeps the last known statuses; the boot error was already reported.
      void api
        .config()
        .then((config) => {
          if (controller.signal.aborted) return
          setTargets(config.targets)
          memory.adoptDeploys(config.deploys ?? [], config.targets)
          runs.setTargets(config.targets)
          refreshRuns()
        })
        .catch(() => undefined)
    }, STATUS_EVERY_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [api, reload, report, runs, memory])

  // While the runs are what is being looked at, the selected run and (now and then) the list are polled.
  const tick = useCallback(() => runs.tick(), [runs])
  usePolling(tick, settings?.pollMs ?? DEFAULT_POLL_MS, tab === 'experiments')

  // Another page starts at its top; the panel itself is what scrolls. Coming back from a run's
  // page to the list on a narrow panel returns to where the list was.
  const listScroll = useRef(0)
  const { pane } = panel
  // Capture the actual position before the list disappears. A pending scroll event may arrive
  // after the detail has already been rendered, especially when opening a row by keyboard.
  useLayoutEffect(() => {
    if (tab !== 'experiments' || panel.compose !== null) return
    root.current?.scrollTo({ top: pane === 'detail' ? 0 : listScroll.current })
    if (pane === 'list') {
      return memory.subscribe(() => {
        if (memory.get().pane === 'detail') listScroll.current = root.current?.scrollTop ?? 0
      })
    }
  }, [memory, pane, tab, panel.compose === null])
  useEffect(() => {
    if (tab !== 'experiments' || panel.compose !== null) root.current?.scrollTo({ top: 0 })
  }, [tab, panel.compose === null])

  const openTab = useCallback((next: EraTab): void => {
    setBanner(null)
    memory.openTab(next)
  }, [memory])

  const composing = tab === 'experiments' && panel.compose !== null
  const guide =
    tab === 'experiments' &&
    panel.compose === null &&
    showGuide({
      onboarding: panel.onboarding,
      historyLoaded: snapshot.historyLoaded,
      runCount: snapshot.runs.length,
      anyOnline: targets.some((target) => target.online),
      hasMachine: targets.length > 0,
    })

  const action = ((): ReactElement | null => {
    if (composing) {
      return (
        <button type="button" className={styles.button} onClick={() => memory.closeCompose()} data-testid="era-compose-later">
          <Icon name="ArrowLeft" /> {t('later')}
        </button>
      )
    }
    if (guide) {
      return (
        <button
          type="button"
          className={styles.link}
          onClick={() => {
            // Skipped, and remembered as such: the projects page is where the self-test is found again.
            memory.finishOnboarding(false)
            openTab('projects')
          }}
          data-testid="era-skip"
        >
          {t('skipSelfTest')}
        </button>
      )
    }
    if (tab === 'experiments' || tab === 'projects') {
      return (
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => memory.openCompose()} data-testid="era-new-experiment">
          <Icon name="Plus" /> {t('newExperiment')}
        </button>
      )
    }
    return null
  })()

  const page = { api, t, targets, settings, report, notice, reload, openTab, memory, runs } satisfies PageProps

  // A page reached by the tabs, by "新建" or by "返回项目库" gets the focus, so that reading and
  // typing carry on from there. The page the panel opens on is not pulled out from under the user.
  const pageArea = useRef<HTMLElement>(null)
  const opened = useRef(false)
  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      return
    }
    const active = globalThis.document?.activeElement
    // Something in the page may have taken the focus already (the field a form returns to). (This
    // runs after whatever the page itself did on opening: it is the panel's effect, the last to run.)
    if (active !== null && active !== undefined && pageArea.current?.contains(active)) return
    pageArea.current?.focus({ preventScroll: true })
  }, [tab, composing])

  // What is scrolled to starts below the pinned header. Its height depends on the width (two rows
  // on a narrow panel) and on the host's text size, so it is measured, not guessed.
  const pinned = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const header = pinned.current
    const scroller = root.current
    if (header === null || scroller === null || typeof ResizeObserver === 'undefined') return
    const apply = (): void => {
      scroller.style.scrollPaddingTop = `${Math.ceil(header.getBoundingClientRect().height) + 8}px`
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(header)
    globalThis.addEventListener?.('resize', apply)
    return () => {
      observer.disconnect()
      globalThis.removeEventListener?.('resize', apply)
    }
  }, [])

  return (
    <div ref={root} className={styles.root} data-appearance={appearance} data-testid="era-panel" role="region" aria-label={t('panel')}>
      {/* The picker's provider wraps the pages (they ask it for paths); its dialog is not inside
          the sized frame, so the frame's width rules never clip it. */}
      <PathPickerProvider api={api} t={t}>
        <div className={styles.frame}>
          {/* Stays in view while the panel scrolls, so the tabs and the main action are always reachable. */}
          <div className={styles.pinned} ref={pinned} data-testid="era-pinned">
          <header className={styles.header}>
            <div className={styles.brand}>
              <span className={styles.mark} aria-hidden="true">
                <i /><i /><i />
              </span>
              ERA
            </div>
            <nav
              className={styles.tabs}
              role="tablist"
              aria-label={t('navigation')}
              onKeyDown={(event) => tabListKeys(event, (index) => openTab(TABS[index]?.id ?? 'experiments'))}
            >
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`era-nav-${item.id}`}
                  aria-selected={tab === item.id}
                  tabIndex={tab === item.id ? 0 : -1}
                  aria-controls="era-page"
                  className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
                  onClick={() => openTab(item.id)}
                  data-testid={`era-tab-${item.id}`}
                >
                  <Icon name={item.icon} /> {t(item.label)}
                </button>
              ))}
            </nav>
            <div className={styles.push}>
              <button type="button" className={styles.iconButton} aria-label={t('toggleTheme')} title={t('toggleTheme')} onClick={toggleTheme} data-testid="era-theme">
                <span className={styles.moon}><Icon name="Moon" /></span>
                <span className={styles.sun}><Icon name="Sun" /></span>
              </button>
              {action}
            </div>
          </header>

          {banner && (
            // One fault, one place: the latest report, in words, with a way to close it.
            <div className={`${styles.banner} ${banner.kind === 'error' ? styles.bannerError : styles.bannerInfo}`} role={banner.kind === 'error' ? 'alert' : 'status'} data-testid="era-banner">
              <span>{banner.text}</span>
              <button type="button" className={styles.link} onClick={() => setBanner(null)} aria-label={t('dismiss')}>
                <Icon name="X" />
              </button>
            </div>
          )}
        </div>

        <main id="era-page" ref={pageArea} tabIndex={-1} role="tabpanel" aria-labelledby={`era-nav-${tab}`} className={styles.pageArea}>
          <PageBoundary
            resetKey={`${tab}:${panel.compose === null}`}
            onLeave={() => {
              memory.closeCompose()
              memory.showPane('list')
              openTab('experiments')
            }}
            t={t}
          >
            {booting && settings === null && !banner && <div className={styles.muted}>{t('loading')}</div>}
            {settings !== null && tab === 'experiments' && <ExperimentsPage {...page} />}
            {settings !== null && tab === 'projects' && <ProjectsPage {...page} />}
            {settings !== null && tab === 'servers' && <ServersPage {...page} />}
            {settings !== null && tab === 'settings' && <SettingsPage {...page} />}
          </PageBoundary>
        </main>
        </div>
      </PathPickerProvider>

      <DeployWatcher api={api} memory={memory} reload={() => reload()} report={report} settings={settings} targets={targets} />
    </div>
  )
}
