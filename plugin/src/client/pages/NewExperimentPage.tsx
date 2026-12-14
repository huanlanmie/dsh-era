import { Icon } from '../components/Icon.tsx'
import type { ReactElement } from 'react'
import { useEffect, useMemo, useState } from 'react'
import type { EntrySummary, TaskSummary } from '../../wire.ts'
import { carryToTarget, newDraft, type ExperimentDraft } from '../draft.ts'
import { formProblems, type EntryFormProblem, type EntryFormValues } from '../entryform.ts'
import { checkFiles, fileProblemText, type FileCheck } from '../filecheck.ts'
import { fmtWhen } from '../format.ts'
import { useStore } from '../hooks.ts'
import { defaultEntry, ofEntry, ofTask, parseChoice } from '../selection.ts'
import type { PageProps } from '../shell.ts'
import { refillFirst, reuseNoteText, reuseNotes, reuseOf, type RunSource } from '../reuse.ts'
import { Field } from '../components/Field.tsx'
import { EntryStartForm, fieldId } from '../components/EntryStartForm.tsx'
import { NumberInput, SelectInput, TextInput } from '../components/controls.tsx'
import styles from '../EraPanel.module.css'

const MAX_ROUNDS = 999

/** What the page knows about the project it is configuring. */
interface Project {
  choice: string
  entry: EntrySummary | null
  task: TaskSummary | undefined
  /** Why nothing can be shown (the machine's projects are not read yet, or the service is too old). */
  waiting: string | null
  version: string
}

/**
 * The new-experiment page: one machine, one project, what that project asks for, and the button
 * that starts it — always saying where. It is independent of the run being looked at: a run may
 * be going on machine A while this page prepares one for machine B.
 *
 * The form is a draft that belongs to (machine, project, version). It survives leaving the page
 * — to fix a server, to look something up — and comes back with what was typed, what was open
 * and where the focus was.
 */
export function NewExperimentPage({ api, t, targets, settings, memory, runs, openTab }: PageProps): ReactElement {
  const snapshot = useStore(runs)
  const panel = useStore(memory)
  const request = panel.compose ?? {}

  // ---- which machine, which project ------------------------------------------------------------------
  // What the page was opened with wins, then what was used last, then the default machine and
  // the first project that can start there.
  const exists = (name: string | null | undefined): name is string => name !== undefined && name !== null && targets.some((target) => target.name === name)
  const targetName = [request.target, panel.composerLast?.target, settings?.defaultTarget].find(exists) ?? targets[0]?.name ?? null
  const target = targets.find((item) => item.name === targetName) ?? null
  const catalog = targetName === null ? undefined : snapshot.catalog[targetName]
  const choice = request.project ?? panel.composerLast?.project ?? (catalog?.entries ? defaultEntry(catalog.entries) : '')

  const project = useMemo<Project>(() => {
    const parsed = parseChoice(choice)
    if (parsed === null) return { choice, entry: null, task: undefined, waiting: null, version: '' }
    if (parsed.kind === 'task') {
      const task = targetName === null ? undefined : runs.taskOf(targetName, parsed.id)
      return { choice, entry: null, task, waiting: null, version: task?.version ?? '' }
    }
    const entry = targetName === null ? undefined : runs.entryOf(targetName, parsed.id)
    if (entry === undefined && (catalog === undefined || catalog.entries === null)) {
      return { choice, entry: null, task: undefined, waiting: catalog?.needsUpgrade ? t('upgradeNotice') : t('readingProjects', { name: targetName ?? '' }), version: '' }
    }
    return { choice, entry: entry ?? null, task: undefined, waiting: null, version: entry?.source.version ?? '' }
  }, [choice, targetName, catalog, runs, t])

  // Where the page is, is where it was last: opened next without being told, it opens here again —
  // also after "用此配置新建", which names a project without going through the pickers.
  useEffect(() => {
    if (targetName !== null && choice !== '') memory.setComposerLast({ target: targetName, project: choice })
  }, [memory, targetName, choice])

  // The projects of the machine are read when the page opens on it.
  useEffect(() => {
    if (targetName !== null && target?.online) void runs.ensureCatalog(targetName)
  }, [runs, targetName, target?.online])

  // ---- the draft --------------------------------------------------------------------------------------
  const draft: ExperimentDraft = memory.draft(targetName ?? '', choice, project.version) ?? newDraft(targetName ?? '', choice, project.version)
  const put = (patch: Partial<ExperimentDraft>): void => memory.putDraft({ ...draft, ...patch, updatedAt: Date.now() })

  const [blurred, setBlurred] = useState<ReadonlySet<string>>(new Set())
  const [attempted, setAttempted] = useState(false)
  const [sending, setSending] = useState(false)
  // File paths as the machine they must be on sees them (filecheck.ts): what was checked, and of what.
  const [fileChecks, setFileChecks] = useState<Readonly<Record<string, FileCheck>>>({})
  const [checking, setChecking] = useState(false)
  const focusId = panel.composerUi.focus
  const machine = target?.name ?? ''

  const problems: EntryFormProblem[] = project.entry ? formProblems(project.entry, draft.values) : []
  const showProblem = (inputId: string): boolean => attempted || blurred.has(inputId)
  const roundsProblem = ((): string | null => {
    if (!project.task) return null
    const text = draft.iterations.trim()
    if (text === '') return null
    const parsed = Number.parseInt(text, 10)
    return Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_ROUNDS ? null : t('v_rounds')
  })()

  /** Asks the machine about the typed file paths (`ids`: some of them; `values`: where to read them, the draft's by default); the first that is not usable there, or null. */
  const checkPaths = async (ids?: readonly string[], values: EntryFormValues = draft.values): Promise<string | null> => {
    const wanted = (project.entry?.inputs ?? []).filter((input) => input.type === 'file' && input.origin !== 'service' && (ids === undefined || ids.includes(input.id)))
    if (targetName === null || wanted.length === 0) return null
    const checks = await checkFiles(
      wanted,
      values,
      (folder) => api.fsList({ target: targetName, path: folder, files: true }),
    )
    setFileChecks((current) => {
      const next = { ...current }
      for (const check of checks) next[check.id] = check
      return next
    })
    const first = checks.find((check) => check.problem !== null)
    return first === undefined ? null : first.id
  }
  /** What is wrong with a typed file path, while the field still holds the path that was checked. */
  const fileFault = (inputId: string): string | null => {
    const check = fileChecks[inputId]
    return check !== undefined && check.value === draft.values[inputId] ? fileProblemText(check, t, machine) : null
  }

  const changeTarget = (name: string): void => {
    // What was typed is the same on any machine; a file picked on one means nothing on another.
    const entry = runs.entryOf(name, project.entry?.entry_id ?? '') ?? null
    const carried = carryToTarget(draft, entry)
    // Where the draft came from is true on any machine too; the page says which one the run was made on.
    if (draft.label !== '' || draft.iterations !== '' || Object.keys(carried).length > 0 || draft.origin !== null) {
      memory.putDraft({ ...newDraft(name, choice, entry?.source.version ?? project.version), values: carried, label: draft.label, iterations: draft.iterations, origin: draft.origin })
    }
    memory.patchCompose({ target: name })
    memory.setComposerLast({ target: name, project: choice })
    setBlurred(new Set())
    setAttempted(false)
  }

  const changeChoice = (next: string): void => {
    // Another project is not the one the run was made with: what the run had is not filled into it.
    memory.patchCompose({ project: next, fromRun: undefined })
    memory.setComposerLast({ target: targetName ?? '', project: next })
    setBlurred(new Set())
    setAttempted(false)
  }

  // ---- "用此配置新建" ----------------------------------------------------------------------------------
  // Where the draft comes from is said at once. What it is filled with waits until the machine's
  // projects are read: until then it is not known whether the project is there, and what it takes now.
  const source = request.fromRun ?? null
  useEffect(() => {
    if (source === null) return
    const origin = { title: source.title, target: source.target, runId: source.run.run_id, sample: source.sample, at: source.at }
    if (draft.origin === null) put({ origin: { ...origin, notes: project.waiting === null ? [] : [{ kind: 'unread' }] } })
    if (project.waiting !== null) return
    // Only what the project takes now is carried (reuse.ts), and what is not is said below.
    const plan = reuseOf(source.run, project.entry)
    put({ values: plan.values, origin: { ...origin, notes: plan.notes } })
    // The request is spent: what the user types from here on is theirs and is not written over.
    memory.patchCompose({ fromRun: undefined })
    const carriedFiles = (project.entry?.inputs ?? []).filter((input) => input.type === 'file' && input.origin !== 'service').map((input) => input.id)
    // To the first field that has to be filled again, if there is one — at once, before the user is typing elsewhere.
    const mustFill = refillFirst(plan.notes) ?? (project.entry === null ? null : formProblems(project.entry, plan.values)[0]?.id ?? null)
    if (mustFill !== null) memory.setComposerUi({ focus: fieldId(mustFill) })
    void checkPaths(carriedFiles, plan.values).then((elsewhere) => {
      // A file that is not there any more is said under its field; the focus follows only if nothing else is being typed.
      const active = globalThis.document?.activeElement
      const typing = active !== null && active !== undefined && 'closest' in active && active.closest('[data-testid="era-compose"] input, [data-testid="era-compose"] textarea') !== null
      if (mustFill === null && elsewhere !== null && !typing) memory.setComposerUi({ focus: fieldId(elsewhere) })
    })
    // The draft of the moment is written, once per source and per state of the machine's projects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, project.waiting, project.entry])

  const submit = async (): Promise<void> => {
    if (sending || targetName === null) return
    setAttempted(true)
    setBlurred(new Set(project.entry?.inputs.map((input) => input.id) ?? []))
    if (problems.length > 0) {
      // To the first field that is wrong, with what is wrong with it said under it.
      memory.setComposerUi({ focus: problems[0] === undefined ? null : fieldId(problems[0].id) })
      return
    }
    if (roundsProblem !== null) {
      memory.setComposerUi({ focus: 'era-field-rounds' })
      return
    }
    // A path of another machine is found here, before anything is sent and started.
    setChecking(true)
    const elsewhere = await checkPaths()
    setChecking(false)
    if (elsewhere !== null) {
      memory.setComposerUi({ focus: fieldId(elsewhere) })
      return
    }
    const label = draft.label.trim()
    setSending(true)
    // The page closes and the run's own page takes over: what was sent is no longer a draft to edit.
    memory.closeCompose()
    try {
      if (project.entry !== null) {
        // Only what the entry declares goes out, under a request id of this one click.
        const created = await runs.startEntry(project.entry, draft.values, { target: targetName, label: label === '' ? undefined : label })
        if (created !== null) memory.dropDraft(targetName, choice, project.version)
        else if (runs.get().submitting === null) memory.openCompose({ target: targetName, project: choice }) // refused outright: back to the form, which is intact
      } else if (project.task !== undefined) {
        const parsed = Number.parseInt(draft.iterations.trim(), 10)
        const created = await runs.createRun(
          { task_id: project.task.id, ...(Number.isFinite(parsed) && parsed > 0 ? { iterations: parsed } : {}), ...(label === '' ? {} : { label }) },
          targetName,
          project.task.title,
        )
        if (created !== null) memory.dropDraft(targetName, choice, project.version)
        else memory.openCompose({ target: targetName, project: choice })
      }
    } finally {
      setSending(false)
    }
  }

  const entry = project.entry
  const startLabel = t('startOn', { name: machine })
  const blocked = entry !== null && (!entry.ready || entry.blockers.length > 0 || !entry.launchable)
  const online = target?.online === true
  const roundsId = 'era-field-rounds'
  const listed = catalog?.entries ?? []
  const mine = listed.filter((item) => item.origin === 'user')
  const official = listed.filter((item) => item.origin !== 'user')
  const tasks = (catalog?.tasks ?? []).filter((item) => item.archived !== true)

  // "用此配置新建": where the draft came from, and what still has to be looked at on the machine chosen now.
  const origin = draft.origin
  const notes = origin === null ? [] : reuseNotes(origin.notes, origin.target, targetName)
  // A machine that is not configured any more has nothing to open: its runs went with it.
  const sourceMachine = origin !== null && targets.some((item) => item.name === origin.target)
  const backToSource = (): void => {
    if (origin === null) return
    // The draft stays what it is (it is kept for this project); the run it came from is opened.
    memory.closeCompose()
    memory.showPane('detail')
    if (origin.sample) runs.openSample()
    else runs.openRun(origin.target, origin.runId)
  }

  return (
    <div className={styles.page}>
      <div className={styles.apart}>
        <h1>{t('newExperiment')}</h1>
        <button type="button" className={styles.link} onClick={() => openTab('projects')}>
          <Icon name="Layers" /> {t('backToProjects')}
        </button>
      </div>
      <form
        className={styles.compose}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        data-testid="era-compose"
        noValidate
      >
        <div className={styles.fields}>
          <Field label={t('runLocation')} id="era-field-target" hint={online ? undefined : target === null ? undefined : t('targetOffline')}>
            <SelectInput value={machine} onChange={(event) => changeTarget(event.target.value)}>
              {targets.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                  {item.online ? '' : ` (${t('targetOffline')})`}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label={t('project')} id="era-field-project">
            <SelectInput value={choice} onChange={(event) => changeChoice(event.target.value)}>
              {choice === '' && (
                <option value="" disabled>
                  {listed.length > 0 || tasks.length > 0 ? t('pickEntry') : t('noEntries')}
                </option>
              )}
              {mine.length > 0 && (
                <optgroup label={t('groupMine')}>
                  {mine.map((item) => (
                    <option key={item.entry_id} value={ofEntry(item)} title={item.blockers.join('\n') || item.summary}>
                      {item.title}
                      {item.ready ? '' : ` (${t('taskNotReady')})`}
                    </option>
                  ))}
                </optgroup>
              )}
              {official.length > 0 && (
                <optgroup label={t('groupOfficial')}>
                  {official.map((item) => (
                    <option key={item.entry_id} value={ofEntry(item)} title={item.blockers.join('\n') || item.summary}>
                      {item.title}
                      {item.ready ? '' : ` (${t('taskNotReady')})`}
                    </option>
                  ))}
                </optgroup>
              )}
              {tasks.length > 0 && (
                <optgroup label={t('legacyTasks')}>
                  {tasks.map((item) => (
                    <option key={item.id} value={ofTask(item)} disabled={!item.ready} title={item.blockers.join('\n')}>
                      {item.title}
                      {item.ready ? '' : ` (${t('taskNotReady')})`}
                    </option>
                  ))}
                </optgroup>
              )}
            </SelectInput>
          </Field>
        </div>

        {project.waiting !== null && (
          <p className={styles.muted} data-testid="era-compose-waiting">
            {project.waiting}
          </p>
        )}

        {origin !== null && (
          <div className={`${styles.box} ${styles.tiny}`} data-testid="era-compose-origin">
            <div className={styles.apart}>
              <strong>{origin.sample ? t('reuseFromSample') : t('reuseFromRun', { title: origin.title })}</strong>
              {(origin.sample || sourceMachine) && (
                <button type="button" className={styles.link} onClick={backToSource} data-testid="era-open-source">
                  {origin.sample ? t('viewSample') : t('viewSourceRun')}
                </button>
              )}
            </div>
            {!origin.sample && <span className={styles.muted}>{t('reuseWhere', { name: origin.target, time: fmtWhen(origin.at) })}</span>}
            {notes.length > 0 && (
              <ul className={styles.changes} data-testid="era-reuse-notes">
                {notes.map((note, index) => (
                  <li key={index}>{reuseNoteText(note, t, origin.sample)}</li>
                ))}
              </ul>
            )}
            <span className={styles.hint}>{t('reuseIsNew')}</span>
          </div>
        )}

        {entry === null && project.task === undefined && project.waiting === null && (
          <p className={styles.muted} data-testid="era-compose-missing">
            {t('composeProjectMissing')}
          </p>
        )}

        {entry !== null && (
          <>
            {entry.summary && <p className={styles.muted}>{entry.summary}</p>}
            {blocked ? (
              <div className={`${styles.msg} ${styles.tiny}`} role="alert" data-testid="era-compose-blocked">
                <strong>{t('projectNotReady')}</strong>
                <ul className={styles.changes}>
                  {entry.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
                <div className={styles.row}>
                  <button type="button" className={styles.button} onClick={() => openTab('projects')}>
                    {entry.launchable ? t('viewMissing') : t('viewSteps')}
                  </button>
                  {!online && (
                    <button type="button" className={styles.button} onClick={() => memory.addMachine(target?.kind === 'local' ? 'local' : 'ssh')}>
                      {t('connectServer')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className={styles.readyNote}>
                  <Icon name="CircleCheck" />
                  <span className={styles.okText}>{entry.credential ? t('projectReadyModel') : t('projectReady')}</span>
                </div>
                <EntryStartForm
                  entry={entry}
                  values={draft.values}
                  problems={problems}
                  showProblem={showProblem}
                  onChange={(id, value) => put({ values: { ...draft.values, [id]: value } })}
                  onBlur={(id) => {
                    setBlurred((current) => new Set(current).add(id))
                    void checkPaths([id])
                  }}
                  target={{ name: machine }}
                  focusId={focusId}
                  onFocused={() => memory.setComposerUi({ focus: null })}
                  fileFault={fileFault}
                  t={t}
                />
              </>
            )}
          </>
        )}

        {project.task !== undefined && (
          <div className={styles.form} data-testid="era-legacy-run-form">
            <p className={`${styles.fieldWide} ${styles.muted}`}>
              {t('originPlugin')} · {t('legacyRunsNote')}
            </p>
            <Field label={t('iterations')} id={roundsId} hint={project.task.default_iterations === null ? undefined : t('defaultHint', { value: String(project.task.default_iterations) })} error={attempted ? roundsProblem : null}>
              <NumberInput min={1} max={MAX_ROUNDS} value={draft.iterations} onChange={(event) => put({ iterations: event.target.value })} />
            </Field>
          </div>
        )}

        {(entry !== null || project.task !== undefined) && (
          <Field label={t('experimentName')} id="era-field-label" hint={t('experimentNameHint')} wide>
            <TextInput value={draft.label} maxLength={200} placeholder={entry?.title ?? project.task?.title ?? ''} onChange={(event) => put({ label: event.target.value })} onBlur={() => memory.setComposerUi({ focus: 'era-field-label' })} />
          </Field>
        )}

        <div className={`${styles.apart} ${styles.divider} ${styles.composeFoot}`}>
          <button
            type="submit"
            className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`}
            disabled={sending || checking || !online || (entry !== null ? blocked : project.task === undefined || !project.task.ready)}
            data-testid="era-start"
          >
            <Icon name="Play" /> {sending ? t('starting') : startLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
