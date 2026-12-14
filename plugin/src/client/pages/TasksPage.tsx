import type { ReactElement } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { TaskSaveResult, TaskSpecJson, TaskSummary } from '../../wire.ts'
import { describeError } from '../api.ts'
import { STEP_LABELS, TaskWizard, problemField } from '../components/TaskWizard.tsx'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { emptyWizard, filesOf, fromSpec, problems as wizardProblems, reviewOf, toSpec, type Wizard } from '../taskspec.ts'
import { menuKeys, placeMenu, useStore } from '../hooks.ts'
import { owedTo, retried, syncReport, type SyncReport } from '../tasksync.ts'
import type { PageProps } from '../shell.ts'
import { ofTask } from '../selection.ts'
import styles from '../EraPanel.module.css'

interface Editor {
  wizard: Wizard
  step: number
  /** A new task (its ID is editable); otherwise an existing task is changed in place. */
  isNew: boolean
  /** The step on which "下一步" or a save was last pressed: its problems are said from then on, not before. */
  tried: number | null
  /** The field to focus: the first one with something to fix. */
  focus: string | null
}

const SOURCE: Record<string, 'source_builtin' | 'source_user' | 'source_synced'> = {
  builtin: 'source_builtin',
  user: 'source_user',
  synced: 'source_synced',
}

/** The first problem of a step (of any step when `step` is null), or null. */
const firstProblem = (wizard: Wizard, step: number | null): string | null => wizardProblems(wizard).find((problem) => step === null || problem.startsWith(`${step}:`)) ?? null

/** Where a problem is: its step, and the field in it. */
function whereOf(problem: string): { step: number; key: string } {
  const cut = problem.indexOf(':')
  return { step: Number(problem.slice(0, cut)), key: problem.slice(cut + 1) }
}

/**
 * What became of a saved task on each machine: where it was saved, who took it, who did not —
 * and, for each machine that has to be asked again, the button that asks it.
 */
function SyncReportView({
  report,
  onClose,
  onRetry,
  syncing,
  t,
}: {
  report: SyncReport
  onClose: () => void
  /** Pushes the task to one machine by hand. */
  onRetry: (target: string) => void
  /** The machine being pushed to now. */
  syncing: string | null
  t: PageProps['t']
}): ReactElement {
  return (
    <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-sync-report" role="status">
      <div className={styles.apart}>
        <strong>
          {report.source === null
            ? t('saved')
            : report.failed > 0
              ? t('savedWithFailures', { name: report.source, ok: report.ok, failed: report.failed })
              : report.ok === 0
                ? t('savedOnly', { name: report.source })
                : t('savedAndSynced', { name: report.source, ok: report.ok })}
        </strong>
        <button type="button" className={styles.link} onClick={onClose} aria-label={t('dismiss')}>
          ✕
        </button>
      </div>
      {report.synced.length > 0 && (
        <ul className={styles.syncList}>
          {report.synced.map((row) => (
            <li key={row.target} className={row.ok ? undefined : styles.errorText} data-testid="era-sync-row" data-target={row.target} data-ok={row.ok ? 'true' : 'false'}>
              <span aria-hidden="true">{row.ok ? '✓' : '✗'}</span> {row.target}
              {!row.ok && (
                // A machine that did not take the task says why, on request: the reason can be long.
                <details className={styles.details}>
                  <summary>{t('syncWhy')}</summary>
                  <div className={styles.wrap}>{row.error ?? ''}</div>
                </details>
              )}
              {!row.ok && (
                // One machine at a time: what this attempt did is said in this row.
                <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => onRetry(row.target)} disabled={syncing !== null} data-testid="era-retry-sync" data-target={row.target}>
                  {syncing === row.target ? t('syncingOne', { name: row.target }) : t('retrySync')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {report.later.length > 0 && (
        <div>
          <div className={styles.muted}>{t('syncLater', { names: report.later.join(t('sep')) })}</div>
          <div className={styles.actions}>
            {report.later.map((name) => (
              <button type="button" className={`${styles.button} ${styles.buttonSmall}`} key={name} onClick={() => onRetry(name)} disabled={syncing !== null} data-testid="era-retry-sync" data-target={name}>
                {syncing === name ? t('syncingOne', { name }) : t('syncNowOn', { name })}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * The tasks of the plugin's own protocol (what versions before original entries ran): each with
 * whether it is ready on this machine, a baseline validation (the initial solution only, no
 * model), and the five-step form that creates and changes them without touching files. They
 * are shown for one machine, which the projects page picks.
 *
 * The form checks one step at a time — "下一步" is refused only by the step it is on, and says
 * so under the field concerned — and what a save became on each machine is reported per machine:
 * "saved" on its own is how a task is later not found on another server.
 */
export function TasksPage({ api, t, targets, report, notice, memory, runs, targetName }: PageProps & { targetName: string }): ReactElement {
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  /** The report of the last save, while the page is not left. */
  const [saved, setSaved] = useState<{ taskId: string; report: SyncReport } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<TaskSummary | null>(null)
  /** The task whose report is shown under its row, and the machine being pushed to. */
  const [shownSync, setShownSync] = useState<string | null>(null)
  const [syncing, setSyncing] = useState<string | null>(null)
  // What the last save of a task became stays with the panel, so that a machine that did not
  // take it is still found after the page was left and come back to.
  const panel = useStore(memory)

  const load = useCallback(async () => {
    try {
      setTasks(await api.listTasks(targetName))
    } catch (error) {
      report(error)
    }
  }, [api, targetName, report])

  useEffect(() => {
    setTasks(null)
    void load()
  }, [load])

  /** Evaluates only the initial solution, with no model: it says whether the task runs on this machine. */
  const validate = async (taskId: string): Promise<void> => {
    setBusyId(taskId)
    try {
      const run = await api.validateTask(taskId, targetName)
      // Opened on the machine it was started on, whatever machine the list was last filtered by.
      runs.openRun(targetName, run.run_id)
      memory.openTab('experiments')
      memory.showPane('detail')
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  /** Sends the task as the host stores it; what each machine made of it is reported by the caller. */
  const persist = async (wizard: Wizard): Promise<TaskSaveResult | null> => {
    try {
      return await api.saveTask(wizard.id.trim(), filesOf(wizard), toSpec(wizard))
    } catch (error) {
      report(error)
      return null
    }
  }

  const remove = async (task: TaskSummary): Promise<void> => {
    setConfirmDelete(null)
    setBusyId(task.id)
    try {
      await api.deleteTask(task.id)
      await load()
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  /** The files and the parsed definition of a task (only v2 tasks can be edited here). */
  const read = async (task: TaskSummary): Promise<{ spec: TaskSpecJson; files: Record<string, string> } | null> => {
    const bundle = await api.taskFiles(task.id, targetName)
    if (bundle.spec === undefined || bundle.spec === null || bundle.spec.schema_version !== 2) {
      report(new Error(t('legacyTask')))
      return null
    }
    return { spec: bundle.spec, files: bundle.files }
  }

  const openEdit = async (task: TaskSummary): Promise<void> => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded !== null) setEditor({ wizard: fromSpec(loaded.spec, loaded.files), step: 1, isNew: false, tried: null, focus: null })
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const openCopy = async (task: TaskSummary): Promise<void> => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded === null) return
      const taken = new Set((tasks ?? []).map((item) => item.id))
      let id = `${task.id}-copy`
      for (let index = 2; taken.has(id); index += 1) id = `${task.id}-copy${index}`
      const wizard = fromSpec(loaded.spec, loaded.files)
      setEditor({ wizard: { ...wizard, id, title: `${task.title} ${t('copyTask')}`, archived: false }, step: 1, isNew: true, tried: null, focus: null })
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const setArchived = async (task: TaskSummary, archived: boolean): Promise<void> => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded === null) return
      const { 'task.yaml': _definition, ...files } = loaded.files
      const result = await api.saveTask(task.id, files, { ...loaded.spec, archived })
      await load()
      remember(task.id, syncReport(result, targets))
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  /** What a save became on each machine: shown now, and kept with the task until the user closes it. */
  const remember = (taskId: string, report: SyncReport): void => {
    setSaved({ taskId, report })
    memory.setSyncReport(taskId, report)
  }

  /**
   * Pushes the task to one machine by hand: the import a save makes, for that machine alone —
   * no run comes of it, however often it is asked. What this attempt did is said in that
   * machine's row; a machine that still will not take it keeps its reason.
   */
  const retrySync = async (taskId: string, target: string): Promise<void> => {
    const last = memory.get().syncReports[taskId] ?? { source: null, synced: [], later: [], ok: 0, failed: 0 }
    setSyncing(target)
    try {
      const attempt = await api.syncTask(taskId, target)
      remember(taskId, retried(last, { target, ok: attempt.ok, error: attempt.error }))
      if (attempt.ok && target === targetName) await load()
    } catch (error) {
      remember(taskId, retried(last, { target, ok: false, error: describeError(error) }))
    } finally {
      setSyncing(null)
    }
  }

  /** "下一步": only the step it is on may refuse it, and it says where. */
  const next = (): void => {
    if (editor === null) return
    const problem = firstProblem(editor.wizard, editor.step)
    if (problem !== null) {
      const where = whereOf(problem)
      setEditor({ ...editor, tried: editor.step, focus: problemField(where.step, where.key) })
      return
    }
    setEditor({ ...editor, step: Math.min(editor.step + 1, STEP_LABELS.length), tried: null, focus: null })
  }

  const back = (): void => {
    if (editor === null) return
    setEditor({ ...editor, step: Math.max(editor.step - 1, 1), tried: null, focus: null })
  }

  /** Saves; before it does, every step is looked over once, and the first step with something to fix is opened on its field. */
  const save = async (thenValidate: boolean): Promise<void> => {
    if (editor === null) return
    const wizard = editor.wizard
    const problem = firstProblem(wizard, null)
    if (problem !== null) {
      const where = whereOf(problem)
      setEditor({ ...editor, step: where.step, tried: where.step, focus: problemField(where.step, where.key) })
      return
    }
    setSaving(true)
    try {
      const result = await persist(wizard)
      if (result === null) return
      setEditor(null)
      await load()
      remember(wizard.id.trim(), syncReport(result, targets))
      if (!result.result.ready) notice(t('savedNotReady', { blockers: result.result.blockers.join('；') }))
      if (thenValidate && result.result.ready) await validate(wizard.id.trim())
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const visible = (tasks ?? []).filter((task) => showArchived || task.archived !== true)
  const archivedCount = (tasks ?? []).length - visible.length
  const last = STEP_LABELS.length

  return (
    <div data-testid="era-tasks">
      {editor !== null ? (
        <>
          <p className={`${styles.muted} ${styles.intro}`}>{t('stepOf', { n: editor.step })}</p>
          <TaskWizard
            t={t}
            server={targetName}
            wizard={editor.wizard}
            isNew={editor.isNew}
            step={editor.step}
            problems={wizardProblems(editor.wizard)}
            showProblems={editor.tried === editor.step}
            focusKey={editor.focus}
            onFocused={() => setEditor({ ...editor, focus: null })}
            onStep={(step) => setEditor({ ...editor, step, tried: null, focus: null })}
            onChange={(wizard) => setEditor({ ...editor, wizard })}
          />
          {editor.step === last && (
            <details className={styles.details} open data-testid="era-task-review">
              <summary>{t('reviewBeforeSave')}</summary>
              <dl className={styles.kv}>
                {reviewOf(editor.wizard, t('primaryMark')).map((row) => (
                  <div key={row.field}>
                    <dt>{t(row.field)}</dt>
                    <dd>{row.text}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled={editor.step === 1 || saving} onClick={back}>
              {t('prevStep')}
            </button>
            {editor.step < last ? (
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={next} data-testid="era-wizard-next">
                {t('nextStep')}
              </button>
            ) : (
              <>
                {/* Two different things, said differently: a save runs nothing; the other also starts a baseline. */}
                <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} disabled={saving} onClick={() => void save(false)} data-testid="era-save-task">
                  {t('saveTask')}
                </button>
                <button type="button" className={styles.button} disabled={saving} onClick={() => void save(true)} data-testid="era-save-and-validate">
                  {t('saveAndValidate')}
                </button>
              </>
            )}
            <button type="button" className={styles.button} disabled={saving} onClick={() => setEditor(null)}>
              {t('cancel')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={styles.apart}>
            <span className={styles.muted}>{tasks === null ? t('loading') : t('tasksCount', { n: visible.length })}</span>
            <div className={styles.row}>
              {archivedCount > 0 && (
                <button type="button" className={styles.button} onClick={() => setShowArchived((current) => !current)}>
                  {showArchived ? t('hideArchived') : `${t('showArchived')} (${archivedCount})`}
                </button>
              )}
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => setEditor({ wizard: emptyWizard('script'), step: 1, isNew: true, tried: null, focus: null })} data-testid="era-new-task">
                {t('newTask')}
              </button>
            </div>
          </div>
          {saved !== null && (
            <SyncReportView
              report={saved.report}
              onClose={() => setSaved(null)}
              onRetry={(target) => void retrySync(saved.taskId, target)}
              syncing={syncing}
              t={t}
            />
          )}
          {tasks !== null && visible.length === 0 && <p className={styles.muted}>{t('noTasks')}</p>}
          {visible.map((task) => {
            const user = task.source === 'user'
            const kept = panel.syncReports[task.id]
            const owed = owedTo(kept)
            const editable = user && task.schema_version === 2
            const source = t(SOURCE[task.source ?? 'builtin'] ?? 'source_builtin')
            return (
              <div className={styles.project} key={task.id} data-testid="era-task-row" data-task={task.id}>
                <div className={`${styles.grow} ${styles.tiny}`}>
                  <strong>
                    {task.title}
                    {task.archived && <span className={`${styles.badge} ${styles.badgeQuiet}`}> {t('archivedBadge')}</span>}
                  </strong>
                  <small className={styles.mono}>
                    {task.id} · {task.template || 'v1'} · {task.primary_label || task.primary_metric}
                    {task.unit ? ` (${task.unit})` : ''} · {t(task.direction === 'min' ? 'lowerIsBetter' : 'higherIsBetter')}
                  </small>
                  {task.summary && <small>{task.summary}</small>}
                  {task.ready ? (
                    <small className={styles.okText}>{t('status_runnable')}</small>
                  ) : (
                    <small className={styles.errorText}>
                      {t('taskNotReady')}
                      {task.blockers.length > 0 && ` · ${task.blockers.join('；')}`}
                    </small>
                  )}
                </div>
                <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} disabled={!task.ready} onClick={() => memory.openCompose({ target: targetName, project: ofTask(task) })} data-testid="era-configure-legacy">
                  {t('configureRun')}
                </button>
                <button type="button" className={styles.button} onClick={() => void validate(task.id)} disabled={!task.ready || busyId !== null} data-testid="era-validate">
                  {busyId === task.id ? t('validating') : t('validateBaseline')}
                </button>
                <details className={styles.menu} onKeyDown={menuKeys} onToggle={(event) => placeMenu(event.currentTarget)}>
                  <summary className={styles.button} aria-label={t('moreActions')}>
                    ⋯
                  </summary>
                  <div className={styles.menuItems} data-menu-items="">
                    <span className={styles.muted}>
                      {source}
                      {task.version ? ` · ${t('taskVersion', { version: task.version })}` : ''}
                    </span>
                    {editable && (
                      <>
                        <button type="button" className={styles.link} onClick={() => void openEdit(task)} disabled={busyId !== null}>
                          {t('editTask')}
                        </button>
                        <button type="button" className={styles.link} onClick={() => void openCopy(task)} disabled={busyId !== null}>
                          {t('copyTask')}
                        </button>
                        <button type="button" className={styles.link} onClick={() => void setArchived(task, task.archived !== true)} disabled={busyId !== null}>
                          {task.archived ? t('unarchiveTask') : t('archiveTask')}
                        </button>
                      </>
                    )}
                    {user && (
                      <button type="button" className={`${styles.link} ${styles.errorText}`} onClick={() => setConfirmDelete(task)} disabled={busyId !== null} data-testid="era-delete-task">
                        {t('deleteTask')}
                      </button>
                    )}
                  </div>
                </details>
                {/* What the last save became on the other machines: found again here, with a way to ask them once more. */}
                {owed.length > 0 && (
                  <small className={`${styles.warnText} ${styles.fieldWide}`} data-testid="era-task-sync-owed">
                    {t('taskSyncOwed', { n: owed.length, names: owed.join(t('sep')) })}{' '}
                    <button type="button" className={styles.link} onClick={() => setShownSync(shownSync === task.id ? null : task.id)} aria-expanded={shownSync === task.id} data-testid="era-show-sync">
                      {t('showSyncResult')}
                    </button>
                  </small>
                )}
                {shownSync === task.id && kept !== undefined && (
                  <div className={styles.fieldWide}>
                    <SyncReportView
                      report={kept}
                      onClose={() => {
                        setShownSync(null)
                        memory.setSyncReport(task.id, null)
                      }}
                      onRetry={(target) => void retrySync(task.id, target)}
                      syncing={syncing}
                      t={t}
                    />
                  </div>
                )}
                {/* What a baseline run would be: on this machine, and of a task that came from there. */}
                <small className={`${styles.fieldWide} ${styles.muted}`} data-testid="era-validate-on">
                  {t('validateOnShort', { name: targetName, source })}
                </small>
              </div>
            )
          })}
        </>
      )}

      {confirmDelete !== null && (
        <ConfirmDialog
          title={t('deleteTask')}
          what={t('confirmDeleteTask', { id: confirmDelete.id })}
          confirmLabel={t('deleteTask')}
          cancelLabel={t('cancel')}
          onConfirm={() => void remove(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
          testId="era-confirm-delete-task"
        />
      )}
    </div>
  )
}
