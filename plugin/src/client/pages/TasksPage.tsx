import type { ReactElement } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { TaskSummary } from '../../wire.ts'
import type { RunRef } from '../EraPanel.tsx'
import type { PageProps } from '../EraPanel.tsx'
import { Field } from '../components/Field.tsx'
import { STEP_LABELS, TaskWizard } from '../components/TaskWizard.tsx'
import { emptyWizard, filesOf, fromSpec, problems as wizardProblems, toSpec, type Wizard } from '../taskspec.ts'
import styles from '../EraPanel.module.css'

interface Editor {
  wizard: Wizard
  step: number
  /** A new task (its ID is editable); otherwise an existing task is changed in place. */
  isNew: boolean
}

/**
 * The tasks of one server: what is there, whether each one is ready to run, the way to find
 * out (a baseline validation: the initial solution only, no model), and the form that
 * creates and changes tasks without touching files — a five-step wizard whose result is the
 * task definition plus its files.
 */
export function TasksPage({ api, t, targets, report, notice, openTab, onOpenRun }: PageProps & { onOpenRun: (ref: RunRef) => void }): ReactElement {
  const online = targets.filter((target) => target.online)
  const [chosen, setChosen] = useState<string | null>(null)
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const target = online.find((item) => item.name === chosen) ?? online[0] ?? null
  const targetName = target?.name ?? null

  const load = useCallback(async () => {
    if (targetName === null) {
      setTasks(null)
      return
    }
    try {
      setTasks(await api.listTasks(targetName))
    } catch (error) {
      report(error)
    }
  }, [api, targetName, report])

  useEffect(() => {
    void load()
  }, [load])

  const validate = async (taskId: string) => {
    if (targetName === null) return
    setBusyId(taskId)
    try {
      const run = await api.validateTask(taskId, targetName)
      onOpenRun({ runId: run.run_id, target: targetName })
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (task: TaskSummary) => {
    if (!globalThis.confirm(t('confirmDeleteTask', { id: task.id }))) return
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
  const read = async (task: TaskSummary) => {
    if (targetName === null) return null
    const bundle = await api.taskFiles(task.id, targetName)
    if (bundle.spec === undefined || bundle.spec === null || bundle.spec.schema_version !== 2) {
      report(new Error(t('legacyTask')))
      return null
    }
    return { spec: bundle.spec, files: bundle.files }
  }

  const openEdit = async (task: TaskSummary) => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded !== null) setEditor({ wizard: fromSpec(loaded.spec, loaded.files), step: 1, isNew: false })
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const openCopy = async (task: TaskSummary) => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded === null) return
      const taken = new Set((tasks ?? []).map((item) => item.id))
      let id = `${task.id}-copy`
      for (let index = 2; taken.has(id); index += 1) id = `${task.id}-copy${index}`
      const wizard = fromSpec(loaded.spec, loaded.files)
      setEditor({ wizard: { ...wizard, id, title: `${task.title} ${t('copyTask')}`, archived: false }, step: 1, isNew: true })
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const setArchived = async (task: TaskSummary, archived: boolean) => {
    setBusyId(task.id)
    try {
      const loaded = await read(task)
      if (loaded === null) return
      const { 'task.yaml': _definition, ...files } = loaded.files
      await api.saveTask(task.id, files, { ...loaded.spec, archived })
      await load()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setBusyId(null)
    }
  }

  const save = async (thenValidate: boolean) => {
    if (editor === null) return
    const broken = wizardProblems(editor.wizard)
    if (broken.length > 0) {
      setEditor({ ...editor, step: Number(broken[0]?.split(':')[0] ?? 1) })
      return
    }
    const wizard = editor.wizard
    setSaving(true)
    try {
      const result = await api.saveTask(wizard.id.trim(), filesOf(wizard), toSpec(wizard))
      setEditor(null)
      await load()
      notice(result.result.ready ? t('saved') : t('savedNotReady', { blockers: result.result.blockers.join('；') }))
      if (thenValidate && result.result.ready) await validate(wizard.id.trim())
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const visible = (tasks ?? []).filter((task) => showArchived || task.archived !== true)
  const archivedCount = (tasks ?? []).length - visible.length

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <h3>{t('tasksTitle')}</h3>
        {editor === null && (
          <div className={styles.actions}>
            {archivedCount > 0 && (
              <button type="button" className={styles.button} onClick={() => setShowArchived((current) => !current)}>
                {showArchived ? t('hideArchived') : `${t('showArchived')} (${archivedCount})`}
              </button>
            )}
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              onClick={() => setEditor({ wizard: emptyWizard('script'), step: 1, isNew: true })}
              data-testid="era-new-task"
            >
              {t('newTask')}
            </button>
          </div>
        )}
      </div>

      {editor !== null ? (
        <>
          <p className={`${styles.muted} ${styles.intro}`}>{t('stepOf', { n: editor.step })}</p>
          <TaskWizard
            t={t}
            server={targetName ?? undefined}
            wizard={editor.wizard}
            isNew={editor.isNew}
            step={editor.step}
            problems={wizardProblems(editor.wizard)}
            onStep={(step) => setEditor({ ...editor, step })}
            onChange={(wizard) => setEditor({ ...editor, wizard })}
          />
          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled={editor.step === 1} onClick={() => setEditor({ ...editor, step: editor.step - 1 })}>
              {t('prevStep')}
            </button>
            {editor.step < STEP_LABELS.length ? (
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => setEditor({ ...editor, step: editor.step + 1 })}>
                {t('nextStep')}
              </button>
            ) : (
              <>
                <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} disabled={saving} onClick={() => void save(false)}>
                  {t('save')}
                </button>
                <button type="button" className={styles.button} disabled={saving} onClick={() => void save(true)}>
                  {t('saveAndValidate')}
                </button>
              </>
            )}
            <button type="button" className={styles.button} disabled={saving} onClick={() => setEditor(null)}>
              {t('cancel')}
            </button>
          </div>
        </>
      ) : targetName === null ? (
        <div className={`${styles.detailEmpty} ${styles.muted}`}>
          <p>{t('noTargets')}</p>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => openTab('servers')}>
            {t('addServer')}
          </button>
        </div>
      ) : (
        <>
          <p className={`${styles.muted} ${styles.intro}`}>{t('tasksIntro')}</p>
          <div className={styles.toolbar}>
            <Field label={t('tasksOn')}>
              <select value={targetName} onChange={(event) => setChosen(event.target.value)}>
                {online.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {tasks === null ? (
            <div className={styles.muted}>{t('loading')}</div>
          ) : visible.length === 0 ? (
            <div className={`${styles.detailEmpty} ${styles.muted}`}>{t('noTasks')}</div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table} data-testid="era-task-table">
                <thead>
                  <tr>
                    <th>{t('task')}</th>
                    <th>{t('template')}</th>
                    <th>{t('metric')}</th>
                    <th>{t('source')}</th>
                    <th>{t('taskState')}</th>
                    <th aria-label={t('validateBaseline')} />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((task) => {
                    const user = task.source === 'user'
                    const editable = user && task.schema_version === 2
                    return (
                      <tr key={task.id} data-testid="era-task-row" data-task={task.id}>
                        <td>
                          <div className={styles.cellName}>
                            {task.title}
                            {task.archived && <span className={styles.badge}>{t('archivedBadge')}</span>}
                          </div>
                          <div className={`${styles.muted} ${styles.mono}`}>{task.id}</div>
                          {task.summary && <div className={styles.cellDetail}>{task.summary}</div>}
                        </td>
                        <td className={styles.nowrap}>{task.template || 'v1'}</td>
                        <td>
                          {task.primary_label || task.primary_metric}
                          {task.unit ? ` (${task.unit})` : ''}
                          <div className={styles.muted}>{t(task.direction === 'min' ? 'lowerIsBetter' : 'higherIsBetter')}</div>
                        </td>
                        <td>
                          <span className={`${styles.badge} ${user ? styles.badgeInfo : ''}`}>
                            {t(task.source === 'user' ? 'source_user' : task.source === 'synced' ? 'source_synced' : 'source_builtin')}
                          </span>
                          {task.version && <div className={`${styles.muted} ${styles.mono}`}>{t('taskVersion', { version: task.version })}</div>}
                        </td>
                        <td>
                          {task.ready ? (
                            <span className={`${styles.badge} ${styles.badgeOk}`}>{t('passed')}</span>
                          ) : (
                            <div className={`${styles.badge} ${styles.badgeError} ${styles.cellDetail}`}>
                              {t('taskNotReady')}
                              {task.blockers.length > 0 && ` · ${task.blockers.join('；')}`}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={`${styles.button} ${styles.buttonSmall} ${styles.buttonPrimary}`}
                              onClick={() => void validate(task.id)}
                              disabled={!task.ready || busyId !== null}
                              title={t('validateHint')}
                            >
                              {t('validateBaseline')}
                            </button>
                            {editable && (
                              <>
                                <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => void openEdit(task)} disabled={busyId !== null}>
                                  {t('editTask')}
                                </button>
                                <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => void openCopy(task)} disabled={busyId !== null}>
                                  {t('copyTask')}
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.button} ${styles.buttonSmall}`}
                                  onClick={() => void setArchived(task, task.archived !== true)}
                                  disabled={busyId !== null}
                                >
                                  {task.archived ? t('unarchiveTask') : t('archiveTask')}
                                </button>
                              </>
                            )}
                            {user && (
                              <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => void remove(task)} disabled={busyId !== null}>
                                {t('deleteTask')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
