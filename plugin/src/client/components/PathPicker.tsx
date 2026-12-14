/**
 * The file and folder picker: one dialog for every path field of the dashboard.
 *
 * A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
 * The dialog is bound to one machine — the one the path will be used on — and says so in its
 * title. The folders come from the host route `fs.list`: through the ERA service of an online
 * server, over ssh for a server without the service yet, or from this machine when no server is
 * named.
 *
 * File mode lets a file be chosen and nothing else: a folder can be entered, never confirmed.
 * A path picked here belongs to the machine it was picked on by construction; a path typed by
 * hand is checked where it is used (see filecheck.ts).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react'
import type { EraParams, FsEntry, FsListing } from '../../wire.ts'
import type { Translate } from '../locales.ts'
import { EraApi, describeError } from '../api.ts'
import type { TargetConfig } from '../../wire.ts'
import { canChoose, chosenFile, findEntry } from '../filecheck.ts'
import { Dialog } from './Dialog.tsx'
import styles from '../EraPanel.module.css'

export interface PickRequest {
  title: string
  /** `dir` chooses a folder; `file` chooses a file. */
  mode: 'dir' | 'file'
  /** The machine the path belongs to: a saved server by name, or the draft of one being added. Omitted: this machine. */
  target?: PathTarget
  /** A folder to open the dialog at. */
  start?: string
  /** A path to have selected once the dialog stands (the file the field already holds). */
  select?: string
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
  children,
}: {
  api: EraApi
  t: Translate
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
      {open !== null && <PathPickerDialog api={api} t={t} request={open} onClose={close} />}
    </PathPickerContext.Provider>
  )
}

/** What a path field calls the machine a path belongs to. */
export function ownerName(target: PathTarget | undefined, t: Translate): string {
  // The form of a machine not saved yet has no name to show: it is "this machine" or "the server in the form".
  if (target === undefined || target.draft?.kind === 'local') return t('pickerThisMachine')
  return target.draft !== undefined ? t('pickerDraftServer') : (target.name ?? t('pickerThisMachine'))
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

function PathPickerDialog({
  api,
  t,
  request,
  onClose,
}: {
  api: EraApi
  t: Translate
  request: Open
  onClose: (path: string | null) => void
}): ReactElement {
  const draft = request.target?.draft
  const targetName = request.target?.name
  const owner = ownerName(request.target, t)
  const fileMode = request.mode === 'file'
  const [listing, setListing] = useState<FsListing | null>(null)
  const [pathInput, setPathInput] = useState(request.start ?? '~')
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [newName, setNewName] = useState('')
  const rows = useRef<HTMLDivElement>(null)

  /** Lists a folder on the machine; what it answered, or null when it could not be read. */
  const load = useCallback(
    async (path: string): Promise<FsListing | null> => {
      setLoading(true)
      setError(null)
      try {
        const result = await api.fsList({ ...(draft !== undefined ? { draft } : { target: targetName }), path, files: fileMode })
        setListing(result)
        setPathInput(result.path)
        setSelected(null)
        return result
      } catch (err) {
        setError(describeError(err))
        return null
      } finally {
        setLoading(false)
      }
    },
    [api, draft, targetName, fileMode],
  )

  useEffect(() => {
    const wanted = request.select
    void load(request.start ?? '~').then((stood) => {
      // The field already held a file: it stands selected in the folder it is in.
      const hit = stood === null || wanted === undefined ? undefined : findEntry(stood, [wanted])
      if (hit !== undefined && hit.kind === 'file') setSelected(hit.path)
    })
    // The dialog opens once per request; a change of machine is a new request (a new field).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enter = (entry: FsEntry | null) => {
    if (entry === null || entry.kind !== 'dir') return
    void load(entry.path)
  }

  const confirm = () => {
    if (fileMode) {
      const file = chosenFile(listing, selected)
      if (file !== null) onClose(file.path)
      return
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
      const made = await api.fsMkdir({ ...(draft !== undefined ? { draft } : { target: targetName }), path: joinPath(listing.path, name) })
      setNewName('')
      await load(made.path)
    } catch (err) {
      setError(describeError(err))
    }
  }

  // Arrow keys walk the rows that can be chosen; a folder in file mode is not one of them.
  const walk = (event: ReactKeyboardEvent, index: number) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : event.key === 'Home' ? -index : event.key === 'End' ? shown.length - 1 - index : 0
    if (step === 0) return
    event.preventDefault()
    ;(rows.current?.querySelectorAll<HTMLElement>('[role="option"]:not([tabindex="-1"])')[(index + step + shown.length) % shown.length])?.focus()
  }

  const crumbs = crumbsOf(listing?.path ?? pathInput)
  const sep = crumbs.separator
  const current = selected ?? listing?.path ?? pathInput
  // File mode confirms a listed file only; folder mode confirms where the dialog stands.
  const canConfirm = fileMode ? chosenFile(listing, selected) !== null : listing !== null

  return (
    <Dialog
      title={`${request.title} · ${owner}`}
      onClose={() => onClose(null)}
      testId="era-path-picker"
      footer={
        <>
          <span className={`${styles.mono} ${styles.pickerCurrent}`} title={current ?? ''}>
            {current}
          </span>
          <button type="button" className={styles.button} onClick={() => onClose(null)}>
            {t('cancel')}
          </button>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={confirm} disabled={!canConfirm} data-testid="era-picker-choose">
            {t('pickerChoose')}
          </button>
        </>
      }
    >
      <p className={`${styles.muted} ${styles.tiny}`}>{fileMode ? t('pickerFileOn', { name: owner }) : t('pickerFolderOn', { name: owner })}</p>
      <div className={styles.toolbar}>
        <label className={`${styles.field} ${styles.fieldGrow}`}>
          <span>{t('pickerPath')}</span>
          <input value={pathInput} onChange={(event) => setPathInput(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void load(pathInput.trim())} className={styles.mono} />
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

      <input className={styles.filter} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('pickerFilter')} aria-label={t('pickerFilter')} />

      <div className={styles.dialogList} ref={rows} role="listbox" aria-label={request.title}>
        {loading && (
          <div className={styles.muted} role="status">
            {t('loading')}
          </div>
        )}
        {!loading && error !== null && <div className={styles.errorText} role="alert">{error}</div>}
        {!loading && error === null && shown.length === 0 && <div className={styles.muted}>{fileMode ? t('pickerNoFiles') : t('pickerEmpty')}</div>}
        {shown.map((entry, index) => {
          const pickable = canChoose(request.mode, entry)
          return (
            <div
              key={entry.path}
              role="option"
              aria-selected={selected === entry.path}
              className={`${styles.pickerRow} ${selected === entry.path ? styles.pickerRowSelected : ''} ${entry.kind === 'dir' ? '' : styles.pickerFile}`}
              onClick={() => {
                // In file mode a folder is gone into, not chosen.
                if (fileMode && entry.kind === 'dir') enter(entry)
                else if (pickable) setSelected(entry.path)
              }}
              onDoubleClick={() => (fileMode && entry.kind === 'file' ? onClose(entry.path) : enter(entry))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  if (fileMode && entry.kind === 'dir') enter(entry)
                  else if (pickable) setSelected(entry.path)
                } else walk(event, index)
              }}
              tabIndex={pickable ? 0 : -1}
              title={fileMode && entry.kind === 'dir' ? t('pickerEnterFolder') : entry.path}
            >
              <span aria-hidden="true">{entry.kind === 'dir' ? '📁' : '📄'}</span>
              <span className={styles.pickerName}>{entry.name}</span>
              {entry.kind === 'file' && entry.size !== null && entry.size !== undefined && <span className={styles.muted}>{Math.max(1, Math.round(entry.size / 1024))} KB</span>}
            </div>
          )
        })}
        {listing?.truncated && <div className={styles.muted}>{t('pickerTruncated')}</div>}
      </div>

      {!fileMode && (
        <div className={styles.toolbar}>
          <label className={`${styles.field} ${styles.fieldGrow}`}>
            <span>{t('pickerNewFolder')}</span>
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={t('pickerFolderName')} />
          </label>
          <button type="button" className={styles.button} onClick={() => void createFolder()} disabled={newName.trim() === '' || listing === null}>
            {t('pickerCreate')}
          </button>
        </div>
      )}
    </Dialog>
  )
}
