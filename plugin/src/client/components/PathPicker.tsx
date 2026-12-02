/**
 * The directory picker: one dialog for every path field of the dashboard.
 *
 * A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
 * The folders come from the host route `fs.list`: through the ERA service of an online server,
 * over ssh for a server without the service yet, or from this machine when no server is named.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react'
import type { EraParams, FsEntry, FsListing, TargetStatus } from '../../wire.ts'
import type { Translate } from '../locales.ts'
import { EraApi, describeError } from '../api.ts'
import type { TargetConfig } from '../../wire.ts'
import styles from '../EraPanel.module.css'

export interface PickRequest {
  title: string
  /** `dir` chooses a folder; `file` may also choose a file. */
  mode: 'dir' | 'file'
  /** Where to look: a saved server by name, or the draft of one being added. Omitted: this machine. */
  target?: PathTarget
  /** A path to open the dialog at. */
  start?: string
}

/** A draft of a `local` target: the host lists this machine's own folders. */
export const THIS_MACHINE: TargetConfig = {
  name: '',
  kind: 'local',
  serviceUrl: 'http://127.0.0.1:18765',
  sshHost: '',
  remotePort: 18765,
  localPort: 18766,
  sshArgs: [],
  pythonBin: '',
  tasksDir: '',
  userTasksDir: '',
  runsDir: '',
  logDir: '',
}

export interface PathTarget {
  name?: string
  draft?: TargetConfig
}

export type PickPath = (request: PickRequest) => Promise<string | null>

const PathPickerContext = createContext<PickPath>(() => Promise.resolve(null))

/** The dialog opener every page uses. */
export function usePathPicker(): PickPath {
  return useContext(PathPickerContext)
}

interface Open extends PickRequest {
  resolve: (path: string | null) => void
}

/** Renders the dialog; put it once around the pages (the shell does). */
export function PathPickerProvider({
  api,
  t,
  targets,
  children,
}: {
  api: EraApi
  t: Translate
  targets: TargetStatus[]
  children: ReactNode
}): ReactElement {
  const [open, setOpen] = useState<Open | null>(null)
  const pick = useCallback<PickPath>((request) => new Promise((resolve) => setOpen({ ...request, resolve })), [])
  const close = (path: string | null) => {
    open?.resolve(path)
    setOpen(null)
  }
  return (
    <PathPickerContext.Provider value={pick}>
      {children}
      {open !== null && <PathPickerDialog api={api} t={t} request={open} targets={targets} onClose={close} />}
    </PathPickerContext.Provider>
  )
}

/** The separator a path is written with, and its crumbs (`C:` › `Users` on Windows, `/` › `home` otherwise). */
function crumbsOf(path: string): { separator: '/' | '\\'; parts: string[] } {
  const separator: '/' | '\\' = path.includes('\\') && !path.slice(2).includes('/') ? '\\' : '/'
  const parts = path.split(/[\\/]/).filter((part) => part !== '')
  return { separator, parts }
}

function joinPath(path: string, name: string): string {
  const { separator } = crumbsOf(path)
  return path.endsWith(separator) ? `${path}${name}` : `${path}${separator}${name}`
}

/** How a listing is fetched: by server name, by a draft, or a draft of this machine. */
function whereOf(choice: string, draft: TargetConfig | undefined): Pick<EraParams['fs.list'], 'target' | 'draft'> {
  if (choice === 'machine') return { draft: THIS_MACHINE }
  if (choice === 'draft' && draft !== undefined) return { draft }
  return { target: choice }
}

function PathPickerDialog({
  api,
  t,
  request,
  targets,
  onClose,
}: {
  api: EraApi
  t: Translate
  request: Open
  targets: TargetStatus[]
  onClose: (path: string | null) => void
}): ReactElement {
  const choices = useMemo(() => {
    const list: Array<{ id: string; label: string }> = targets.map((target) => ({ id: target.name, label: target.name }))
    if (request.target?.draft !== undefined) list.unshift({ id: 'draft', label: t('pickerDraftServer') })
    list.unshift({ id: 'machine', label: t('pickerThisMachine') })
    return list
  }, [targets, request.target?.draft, t])
  const initial = request.target?.draft !== undefined ? 'draft' : (request.target?.name ?? 'machine')
  const [choice, setChoice] = useState<string>(initial)
  const [listing, setListing] = useState<FsListing | null>(null)
  const [pathInput, setPathInput] = useState(request.start ?? '~')
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [newName, setNewName] = useState('')

  const draft = choice === 'draft' ? request.target?.draft : undefined
  const current = selected ?? listing?.path ?? pathInput

  const load = useCallback(
    async (path: string) => {
      setLoading(true)
      setError(null)
      try {
        const base = whereOf(choice, draft)
        const result = await api.fsList({ ...base, path, files: request.mode === 'file' })
        setListing(result)
        setPathInput(result.path)
        setSelected(null)
      } catch (err) {
        setError(describeError(err))
      } finally {
        setLoading(false)
      }
    },
    [api, choice, draft, request.mode],
  )

  // Opening, and every change of server, starts at the home folder (or at the path the field had).
  useEffect(() => {
    void load(request.start && choice === initial ? request.start : '~')
    // The start path applies to the server the dialog opened with only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice])

  const enter = (entry: FsEntry | null) => {
    if (entry === null || entry.kind !== 'dir') return
    void load(entry.path)
  }

  const choose = () => {
    if (request.mode === 'file' && selected !== null && selected !== listing?.path) {
      const entry = listing?.entries.find((item) => item.path === selected)
      if (entry?.kind === 'file') {
        onClose(selected)
        return
      }
    }
    if (selected !== null) onClose(selected)
    else onClose(listing?.path ?? (pathInput.trim() || null))
  }

  const shown = useMemo(() => {
    const entries = listing?.entries ?? []
    const needle = filter.trim().toLowerCase()
    return needle === '' ? entries : entries.filter((entry) => entry.name.toLowerCase().includes(needle))
  }, [listing, filter])

  const createFolder = async () => {
    const name = newName.trim()
    if (name === '' || listing === null) return
    try {
      const base = whereOf(choice, draft)
      const made = await api.fsMkdir({ ...base, path: joinPath(listing.path, name) })
      setNewName('')
      await load(made.path)
      setSelected(made.path)
    } catch (err) {
      setError(describeError(err))
    }
  }

  const crumbs = crumbsOf(listing?.path ?? pathInput)
  const sep = crumbs.separator

  return (
    <div className={styles.modalOverlay} role="presentation" onKeyDown={(event) => event.key === 'Escape' && onClose(null)}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={request.title}>
      <div className={styles.dialogHeader}>
        <h3>{request.title}</h3>
        <button type="button" className={styles.link} onClick={() => onClose(null)} aria-label={t('cancel')}>
          ✕
        </button>
      </div>

      <div className={styles.toolbar}>
        <label className={styles.field}>
          <span>{t('pickerServer')}</span>
          <select value={choice} onChange={(event) => setChoice(event.target.value)}>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className={`${styles.field} ${styles.fieldGrow}`}>
          <span>{t('pickerPath')}</span>
          <input
            value={pathInput}
            onChange={(event) => setPathInput(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && void load(pathInput.trim())}
            className={styles.mono}
          />
        </label>
        <button type="button" className={styles.button} onClick={() => listing?.parent && void load(listing.parent)} disabled={listing?.parent == null}>
          {t('pickerUp')}
        </button>
        <button type="button" className={styles.button} onClick={() => listing && void load(listing.home)}>
          {t('pickerHome')}
        </button>
      </div>

      <div className={styles.crumbs} aria-label="breadcrumb">
        {crumbs.parts.length === 0
          ? sep
          : crumbs.parts.map((part, index) => {
              const upTo = crumbs.parts.slice(0, index + 1).join(sep)
              const target = sep === '\\' && index === 0 ? `${upTo}${sep}` : `${sep}${upTo}`
              return (
                <span key={upTo}>
                  {index > 0 && <span className={styles.muted}> › </span>}
                  <button type="button" className={styles.link} onClick={() => void load(target)}>
                    {part}
                  </button>
                </span>
              )
            })}
      </div>

      <input className={styles.filter} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('pickerFilter')} />

      <div className={styles.dialogList}>
        {loading && <div className={styles.muted}>{t('loading')}</div>}
        {error !== null && !loading && <div className={styles.errorText}>{error}</div>}
        {!loading && error === null && shown.length === 0 && <div className={styles.muted}>{t('pickerEmpty')}</div>}
        {shown.map((entry) => {
          const pickable = entry.kind === 'dir' || request.mode === 'file'
          return (
            <div
              key={entry.path}
              role="option"
              aria-selected={selected === entry.path}
              className={`${styles.pickerRow} ${selected === entry.path ? styles.pickerRowSelected : ''} ${entry.kind === 'dir' ? '' : styles.pickerFile}`}
              onClick={() => pickable && setSelected(entry.path)}
              onDoubleClick={() => enter(entry)}
              onKeyDown={(event) => event.key === 'Enter' && (entry.kind === 'dir' ? enter(entry) : setSelected(entry.path))}
              tabIndex={pickable ? 0 : -1}
            >
              <span aria-hidden="true">{entry.kind === 'dir' ? '📁' : '📄'}</span>
              <span className={styles.pickerName}>{entry.name}</span>
              {entry.kind === 'file' && entry.size !== null && entry.size !== undefined && <span className={styles.muted}>{Math.max(1, Math.round(entry.size / 1024))} KB</span>}
            </div>
          )
        })}
        {listing?.truncated && <div className={styles.muted}>{t('pickerTruncated')}</div>}
      </div>

      <div className={styles.toolbar}>
        <label className={`${styles.field} ${styles.fieldGrow}`}>
          <span>{t('pickerNewFolder')}</span>
          <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={t('pickerFolderName')} />
        </label>
        <button type="button" className={styles.button} onClick={() => void createFolder()} disabled={newName.trim() === '' || listing === null}>
          {t('pickerCreate')}
        </button>
      </div>

      <div className={styles.dialogFooter}>
        <span className={`${styles.mono} ${styles.pickerCurrent}`} title={current ?? ''}>
          {current}
        </span>
        <button type="button" className={styles.button} onClick={() => onClose(null)}>
          {t('cancel')}
        </button>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={choose} disabled={listing === null}>
          {t('pickerChoose')}
        </button>
      </div>
    </div>
    </div>
  )
}
