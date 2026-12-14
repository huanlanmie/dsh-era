import { Icon } from './Icon.tsx'
import { useRef, type KeyboardEvent, type ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import { fmtTime, fmtWhen } from '../format.ts'
import { phaseOf } from '../runstate.ts'
import { STATUS_ORDER, type ListedRun, type RunFilter, type RunKind } from '../runlist.ts'
import { StateBadge } from './StateBadge.tsx'
import styles from '../EraPanel.module.css'

export const KIND_LABEL: Record<RunKind, 'kind_mine' | 'kind_official' | 'kind_selftest' | 'kind_legacy'> = {
  mine: 'kind_mine',
  official: 'kind_official',
  selftest: 'kind_selftest',
  legacy: 'kind_legacy',
}

interface Props {
  /** The runs the filter lets through, newest first. */
  runs: ListedRun[]
  /** How many there are without the filter. */
  total: number
  selected: { target: string; runId: string } | null
  names: (run: ListedRun) => { title: string; project: string; kind: RunKind }
  filter: RunFilter
  onFilter: (patch: Partial<RunFilter>) => void
  /** Look at a run (the keyboard moving through the list does this as it goes). */
  onSelect: (run: ListedRun) => void
  /** Look at a run and bring its page to the front (what a click, Enter or Space does). */
  onOpen: (run: ListedRun) => void
  machines: ReadonlyArray<{ name: string; online: boolean }>
  /** The machines that could not be asked, with when their runs were last seen. */
  offline: ReadonlyArray<{ name: string; syncedAt: number | null }>
  /** The run being looked at is not among those the filter lets through. */
  selectedHidden: boolean
  onShowSelected: () => void
  loaded: boolean
  /** The machines shown may have runs older than what was read. */
  more: boolean
  loadingMore: boolean
  onLoadMore: () => void
  t: Translate
}

const isCurrent = (selected: { target: string; runId: string } | null, run: ListedRun): boolean =>
  selected !== null && selected.target === run.target && selected.runId === run.run_id

/**
 * The runs of every machine in one list: newest first, by status, machine or name. Choosing a
 * row is looking at that run; where a new experiment would run is decided elsewhere.
 */
export function RunList({ runs, total, selected, names, filter, onFilter, onSelect, onOpen, machines, offline, selectedHidden, onShowSelected, loaded, more, loadingMore, onLoadMore, t }: Props): ReactElement {
  const list = useRef<HTMLUListElement>(null)

  const options = (): HTMLElement[] => [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]

  const moveTo = (index: number): void => {
    const option = options()[index]
    if (option === undefined) return
    option.focus()
    const run = runs[index]
    if (run !== undefined) onSelect(run)
  }

  // Up and down move through the runs, and look at each one as it goes; Enter or Space opens it.
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>): void => {
    const focused = options().findIndex((option) => option === globalThis.document?.activeElement)
    const last = runs.length - 1
    if (event.key === 'Enter' || event.key === ' ') {
      const run = runs[focused < 0 ? 0 : focused]
      if (run !== undefined) {
        event.preventDefault()
        onOpen(run)
      }
      return
    }
    const next =
      event.key === 'ArrowDown' ? Math.min(last, (focused < 0 ? -1 : focused) + 1)
      : event.key === 'ArrowUp' ? Math.max(0, (focused < 0 ? runs.length : focused) - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : null
    if (next === null) return
    event.preventDefault()
    moveTo(next)
  }

  const focusedIndex = Math.max(0, runs.findIndex((run) => isCurrent(selected, run)))

  return (
    <aside className={styles.runList} data-testid="era-run-list">
      <div className={styles.listHead}>
        <strong>
          {t('recentRuns')}
          <span className={styles.muted}> {total}</span>
        </strong>
      </div>
      <label className={styles.searchField}>
        <Icon name="Search" />
        <input
          type="search"
          className={styles.search}
          aria-label={t('searchRuns')}
          placeholder={t('searchRuns')}
          value={filter.query}
          onChange={(event) => onFilter({ query: event.target.value })}
        />
      </label>
      <div className={styles.runFilters}>
        <select aria-label={t('filterByStatus')} value={filter.status} onChange={(event) => onFilter({ status: event.target.value as RunFilter['status'] })}>
          <option value="all">{t('status_all')}</option>
          {STATUS_ORDER.map((state) => (
            <option key={state} value={state}>
              {t(`state_${state}`)}
            </option>
          ))}
        </select>
        {machines.length > 1 && (
          <select aria-label={t('filterByMachine')} value={filter.target} onChange={(event) => onFilter({ target: event.target.value })}>
            <option value="all">{t('allMachines')}</option>
            {machines.map((machine) => (
              <option key={machine.name} value={machine.name}>
                {machine.name}
                {machine.online ? '' : ` (${t('targetOffline')})`}
              </option>
            ))}
          </select>
        )}
      </div>

      {offline.map((machine) => (
        <p className={styles.offlineNote} key={machine.name} role="status">
          {machine.syncedAt === null
            ? t('machineOfflineNoSync', { name: machine.name })
            : t('machineOfflineStale', { name: machine.name, time: fmtTime(new Date(machine.syncedAt).toISOString()) })}
        </p>
      ))}

      {selectedHidden && (
        <p className={styles.hiddenBar}>
          {t('selectedOutsideFilter')}{' '}
          <button type="button" className={styles.link} onClick={onShowSelected}>
            {t('showSelected')}
          </button>
        </p>
      )}

      <ul ref={list} className={styles.runItems} role="listbox" aria-label={t('recentRuns')} onKeyDown={onKeyDown}>
        {runs.map((run, index) => {
          const current = isCurrent(selected, run)
          const { title, kind } = names(run)
          const phase = phaseOf({ run, upstream: null, reachable: !run.stale, stopRequested: false })
          return (
            <li
              key={`${run.target}\n${run.run_id}`}
              role="option"
              aria-selected={current}
              tabIndex={index === focusedIndex ? 0 : -1}
              className={`${styles.runItem} ${current ? styles.runItemPicked : ''}`}
              onClick={() => onOpen(run)}
            >
              <span className={styles.rowTitle} title={title}>
                {title}
              </span>
              <span className={styles.rowTop} title={fmtTime(run.created_at)}>{fmtWhen(run.created_at)}</span>
              <span className={styles.rowMeta} title={`${run.target} · ${t(KIND_LABEL[kind])}`}>
                {run.target} · {t(KIND_LABEL[kind])}
              </span>
              <StateBadge phase={phase} t={t} compact />
            </li>
          )
        })}
      </ul>

      {/* A long history is read a page at a time: the rest comes when it is asked for. */}
      {loaded && more && (
        <button type="button" className={`${styles.button} ${styles.loadMore}`} onClick={onLoadMore} disabled={loadingMore} data-testid="era-load-more">
          {loadingMore ? t('readingOlder') : t('loadMore')}
        </button>
      )}

      {runs.length === 0 && (
        <p className={styles.listEmpty}>
          {!loaded ? t('readingHistory') : total === 0 ? t('emptyRuns') : t('noRunsInFilter')}
        </p>
      )}
      {loaded && total > 0 && runs.length === 0 && (
        <button type="button" className={styles.link} onClick={() => onFilter({ status: 'all', target: 'all', query: '' })}>
          {t('showAllRuns')}
        </button>
      )}
    </aside>
  )
}
