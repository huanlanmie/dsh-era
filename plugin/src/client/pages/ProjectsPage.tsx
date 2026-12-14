import { Icon } from '../components/Icon.tsx'
import { useEffect, useState, type ReactElement } from 'react'
import type { EntryProblem, EntrySummary } from '../../wire.ts'
import { useStore } from '../hooks.ts'
import { afterSelfTest, selfTestState } from '../onboarding.ts'
import { registrationSupport } from '../registration.ts'
import { SELF_TEST, ofEntry } from '../selection.ts'
import type { PageProps } from '../shell.ts'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { RegistrationWizard } from '../components/RegistrationWizard.tsx'
import { TasksPage } from './TasksPage.tsx'
import styles from '../EraPanel.module.css'

/** The example descriptor the "add my own project" note shows, as the entries README gives it. */
const EXAMPLE = `{
  "schema_version": 1,
  "entry_id": "my-search",
  "title": "我的搜索",
  "summary": "一句话说明它做什么。",
  "source": { "kind": "project", "label": "my project",
              "files": { "search.py": "<sha256>" } },
  "root": "\${entries_dir}",
  "launch": { "command": ["\${python}", "search.py"], "cwd": "." },
  "inputs": [
    { "id": "prompt", "type": "text", "flag": "--prompt",
      "required": true, "label": "提示词" }
  ],
  "prompt": { "channel": "argv", "input": "prompt" },
  "outputs": { "root": "run://results" },
  "success": { "exit_code": 0, "files": [] }
}`

/**
 * One project of the machine: what it is, the version of its own files, whether it can start,
 * and the one thing to do with it.
 */
function ProjectRow({
  entry,
  open,
  onToggle,
  onCompose,
  onRefresh,
  t,
}: {
  entry: EntrySummary
  open: boolean
  onToggle: () => void
  onCompose: () => void
  /** Offered for a project of the user's own whose files differ from the registered version. */
  onRefresh?: () => void
  t: PageProps['t']
}): ReactElement {
  const missing = entry.dependencies.filter((item) => !item.ok)
  const ready = entry.launchable && entry.ready
  const mine = entry.origin === 'user'
  // Said by the service since it learned to register from the dashboard; an older one says nothing.
  const changed = entry.source.changed ?? []
  return (
    <div className={styles.project} data-testid="era-project" data-entry={entry.entry_id}>
      <span className={styles.tile}><Icon name={mine ? 'Folder' : 'BookOpen'} /></span>
      <div className={`${styles.grow} ${styles.tiny}`}>
        <strong>{entry.title}</strong>
        <small>{entry.summary}</small>
        {mine && (
          <small className={styles.mono} data-testid="era-project-version">
            {t('fileVersion')} {entry.source.version === '' ? t('notReported') : entry.source.version}
          </small>
        )}
      </div>
      {ready ? (
        <>
          <span className={`${styles.badge} ${styles.badgeOk}`}>{t('status_runnable')}</span>
          <button type="button" className={styles.button} onClick={onCompose} data-testid="era-configure">
            <Icon name="Plus" /> {t('configureExperiment')}
          </button>
        </>
      ) : entry.launchable ? (
        <>
          <span className={`${styles.badge} ${styles.badgeWarn}`}>
            {t('missingConditions', { n: entry.blockers.length + missing.length })}
            {missing[0] ? ` · ${missing[0].label}` : ''}
          </span>
          <button type="button" className={styles.button} onClick={onToggle} aria-expanded={open}>
            {t('viewMissing')}
          </button>
        </>
      ) : (
        <>
          <span className={`${styles.badge} ${styles.badgeQuiet}`}>{t('needsJupyter')}</span>
          <button type="button" className={styles.button} onClick={onToggle} aria-expanded={open}>
            {t('viewSteps')}
          </button>
        </>
      )}
      {open && !ready && (
        <div className={`${styles.fieldWide} ${styles.tiny}`}>
          {/* The files that differ come first: they are what the user can set right from here. */}
          {changed.length > 0 && (
            <>
              <p className={styles.hint}>
                {t('changedFiles')} ({changed.length})
              </p>
              <ul className={styles.changes}>
                {changed.map((file) => (
                  <li key={file} className={styles.mono}>
                    {file}
                  </li>
                ))}
              </ul>
              {onRefresh !== undefined && (
                <div className={styles.actions}>
                  <button type="button" className={styles.button} onClick={onRefresh} data-testid="era-refresh-version">
                    {t('refreshVersion')}
                  </button>
                </div>
              )}
            </>
          )}
          {entry.blockers.length > 0 && (
            <ul className={styles.changes}>
              {entry.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          )}
          {missing.length > 0 && (
            <ul className={styles.changes}>
              {missing.map((item) => (
                <li key={`${item.kind}:${item.label}`}>
                  <span className={styles.errorText}>✗</span> {item.label}
                  <span className={styles.muted}> · {item.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {entry.dependencies.length > missing.length && (
            <details className={styles.details}>
              <summary>{t('viewAllDependencies')}</summary>
              <ul className={styles.changes}>
                {entry.dependencies.map((item) => (
                  <li key={`${item.kind}:${item.label}`}>
                    <span className={item.ok ? styles.okText : styles.errorText}>{item.ok ? '✓' : '✗'}</span> {item.label}
                    <span className={styles.muted}> · {item.detail}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!entry.launchable && entry.manual && <p className={styles.muted}>{t('entryManual', { manual: entry.manual })}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * "项目与示例": what there is to run on one machine, each with whether it can start and the one
 * thing to do with it — my projects (with the version of their own files, and registering one
 * from the dashboard), the official examples, the self-test and the notebooks that run by hand,
 * how to add a project of one's own, and (folded away) the tasks of the plugin's own from before
 * original entries existed. A group with nothing in it takes no space.
 *
 * While the registration form is open it stands in place of the page: registering a project is
 * one thing with a beginning and an end, not a column beside the list.
 */
export function ProjectsPage(props: PageProps): ReactElement {
  const { t, targets, settings, memory, runs: store } = props
  const snapshot = useStore(store)
  const panel = useStore(memory)
  const [openId, setOpenId] = useState<string | null>(null)
  const [entriesDir, setEntriesDir] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  /** The descriptor files of the machine that did not load (null: not read, or an older service). */
  const [broken, setBroken] = useState<EntryProblem[] | null>(null)
  /** The project whose version the user asked to record again, until the answer. */
  const [refreshing, setRefreshing] = useState<EntrySummary | null>(null)

  const online = targets.filter((target) => target.online)
  const wanted = panel.projectsMachine ?? settings?.defaultTarget ?? null
  const machine = online.find((target) => target.name === wanted) ?? online[0] ?? null
  const name = machine?.name ?? null
  // Whether the machine's service registers projects from the dashboard (it also names the
  // descriptor files that did not load, and records a version again).
  const registers = registrationSupport(machine, store.get().catalog[name ?? '']?.needsUpgrade === true) === 'yes'

  // Opened for one project's conditions (from a self-test that found something to fix).
  useEffect(() => {
    const id = memory.takeFocusProject()
    if (id !== null) setOpenId(id)
  }, [memory])

  /** Which descriptor files of the machine did not load; an older service is not asked. */
  const readProblems = (): void => {
    if (name === null || !registers) {
      setBroken(null)
      return
    }
    void props.api.entryProblems(name).then(
      (answer) => setBroken(answer.problems),
      () => setBroken(null),
    )
  }

  useEffect(() => {
    if (name === null) return
    void store.ensureCatalog(name)
    setEntriesDir(null)
    setBroken(null)
    readProblems()
    const target = settings?.targets.find((item) => item.name === name)
    if (target === undefined) return
    // Where this machine's own entry descriptors live, as the host says (a host that predates the answer says nothing).
    void props.api.targetDefaults(target).then(
      (defaults) => setEntriesDir(defaults.entriesDir ?? null),
      () => setEntriesDir(null),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, props.api, registers])

  /** Reads the machine's projects again: after a save, a refresh, or because the user asked. */
  const recheck = (): void => {
    if (name === null) return
    setChecking(true)
    readProblems()
    void store.ensureCatalog(name, true).finally(() => setChecking(false))
  }

  /** "查看登记说明": the folded note on how a project is added, opened where it stands. */
  const showHelp = (): void => setHelpOpen(true)

  // The note just asked for is brought into view, once it stands open.
  useEffect(() => {
    if (helpOpen) globalThis.document?.querySelector('[data-testid="era-add-project"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [helpOpen])

  /** Records the version of a project as its files are now: the machine answers, the list is read again. */
  const refreshVersion = async (): Promise<void> => {
    const entry = refreshing
    if (entry === null || name === null) return
    setRefreshing(null)
    try {
      const view = await props.api.refreshEntry(entry.entry_id, name)
      props.notice(t('refreshVersionDone', { title: view.summary?.title ?? entry.title, version: view.summary?.source.version || view.version }))
      await store.ensureCatalog(name, true)
      readProblems()
    } catch (error) {
      // Said by the service when a file is gone or cannot be read: the registration stays as it was.
      props.report(error)
    }
  }

  /** The read-only sample result (sample.ts), where a run would be looked at. */
  const openSample = (): void => {
    store.openSample()
    memory.openTab('experiments')
    memory.showPane('detail')
  }

  if (targets.length === 0) {
    return (
      <div className={`${styles.page} ${styles.detailEmpty} ${styles.muted}`} data-testid="era-projects-no-targets">
        <p>{t('noTargets')}</p>
        <div className={styles.row}>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => memory.addMachine('local')}>
            {t('setUpLocal')}
          </button>
          <button type="button" className={styles.button} onClick={() => memory.addMachine('ssh')}>
            {t('connectServer')}
          </button>
        </div>
      </div>
    )
  }

  // The registration form stands in place of the page for as long as it is open.
  if (panel.registration !== null) {
    return (
      <div className={`${styles.page} ${styles.stack}`} data-testid="era-projects">
        <RegistrationWizard
          api={props.api}
          t={t}
          memory={memory}
          targets={targets}
          settings={settings}
          needsUpgrade={(target) => store.get().catalog[target]?.needsUpgrade === true}
          onSaved={(target) => {
            // The machine lists its entries again, so the entry is seen to be on its list.
            void store.ensureCatalog(target, true)
            if (target === name) readProblems()
          }}
          onConfigure={(target, entryId) => {
            memory.setProjectsMachine(target)
            memory.openCompose({ target, project: `entry:${entryId}` })
          }}
        />
      </div>
    )
  }

  const catalog = name === null ? undefined : snapshot.catalog[name]
  const entries = catalog?.entries ?? null
  const mine = (entries ?? []).filter((entry) => entry.origin === 'user' && entry.entry_id !== SELF_TEST)
  const official = (entries ?? []).filter((entry) => entry.origin !== 'user' && entry.entry_id !== SELF_TEST)
  const selfTest = (entries ?? []).find((entry) => entry.entry_id === SELF_TEST) ?? null
  const selfState = machine === null ? null : selfTestState({ machine, catalog, waitedMs: 0 })
  const next = afterSelfTest(entries)

  /** A project row on this machine, with what the page can do for it. */
  const row = (entry: EntrySummary): ReactElement => (
    <ProjectRow
      key={entry.entry_id}
      entry={entry}
      open={openId === entry.entry_id}
      onToggle={() => setOpenId(openId === entry.entry_id ? null : entry.entry_id)}
      onCompose={() => name !== null && memory.openCompose({ target: name, project: ofEntry(entry) })}
      onRefresh={name !== null && registers ? () => setRefreshing(entry) : undefined}
      t={t}
    />
  )

  return (
    <div className={`${styles.page} ${styles.stack}`} data-testid="era-projects">
      <div className={styles.apart}>
        <h1>{t('tab_projects')}</h1>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            if (name !== null) {
              memory.setProjectsMachine(name)
              memory.openRegistration(name)
            }
          }}
          data-testid="era-register-project"
        >
          <Icon name="FolderPlus" /> {t('registerProject')}
        </button>
      </div>
      <div className={styles.projectTools}>
        <label className={styles.inline}>
          <span>{t('runLocation')}</span>
          <select value={name ?? ''} onChange={(event) => memory.setProjectsMachine(event.target.value)} aria-label={t('runLocation')}>
            {online.map((target) => (
              <option key={target.name} value={target.name}>
                {target.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.link} onClick={recheck} disabled={checking || name === null} data-testid="era-recheck-projects">
          <Icon name="RefreshCw" /> {checking ? t('status_checking') : t('recheck')}
        </button>
      </div>

      {machine === null ? (
        <p className={styles.muted}>{t('allMachinesOffline', { names: targets.filter((target) => !target.online).map((target) => target.name).join(t('sep')) })}</p>
      ) : catalog?.needsUpgrade ? (
        <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-projects-upgrade">
          <strong>{t('upgradeTitle', { name: name ?? '' })}</strong>
          <p className={styles.hint}>{t('upgradeText')}</p>
          <button type="button" className={styles.button} onClick={() => memory.openTab('servers')}>
            {machine.kind === 'ssh' ? t('viewDeploy') : t('goToServers')}
          </button>
        </div>
      ) : entries === null ? (
        <p className={styles.muted}>{catalog?.problem ?? t('readingProjects', { name: name ?? '' })}</p>
      ) : (
        <>
          <section className={styles.group} data-testid="era-projects-mine">
            <h2 className={styles.groupTitle}>{t('groupMine')}</h2>
            <div className={styles.box}>
              {mine.length === 0 && <p className={`${styles.muted} ${styles.tiny}`}>{t('noOwnProjects')}</p>}
              {mine.map(row)}
              {broken !== null && broken.length > 0 && (
                <div className={`${styles.project} ${styles.tiny}`} data-testid="era-descriptor-problems">
                  <div className={`${styles.grow} ${styles.tiny}`}>
                    <strong>{t('descriptorProblemsTitle', { n: broken.length })}</strong>
                    <ul className={styles.changes}>
                      {broken.map((item) => (
                        <li key={`${item.file}:${item.field}:${item.message}`}>
                          <span className={styles.mono}>{item.file}</span>
                          {item.field !== '' && (
                            <>
                              {' · '}
                              <span className={styles.mono}>{item.field}</span>
                            </>
                          )}
                          {' · '}
                          {item.message}
                        </li>
                      ))}
                    </ul>
                    <p className={styles.hint}>{t('descriptorProblemsHint')}</p>
                  </div>
                  <div className={styles.actions}>
                    <button type="button" className={styles.button} onClick={showHelp}>
                      {t('descriptorProblemsHelp')}
                    </button>
                    <button type="button" className={styles.button} onClick={recheck} disabled={checking}>
                      {checking ? t('status_checking') : t('recheck')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            {(mine.length > 0 || entriesDir) && <p className={styles.muted}>{entriesDir === null ? t('myProjectsHint') : t('myProjectsHintDir', { dir: entriesDir })}</p>}
          </section>

          {official.length > 0 && (
            <section className={styles.group} data-testid="era-projects-official">
              <h2 className={styles.groupTitle}>{t('groupOfficial')}</h2>
              <div className={styles.box}>{official.map(row)}</div>
            </section>
          )}

          <section className={styles.group} data-testid="era-projects-selftest">
            <h2 className={styles.groupTitle}>{t('groupSamples')}</h2>
            <div className={styles.box}>
              {selfTest !== null && selfState !== null && name !== null ? (
                <div className={styles.project}>
                  <div className={`${styles.grow} ${styles.tiny}`}>
                    <strong>{t('selfTestTitle')}</strong>
                    <small>{t('selfTestWhat')}</small>
                  </div>
                  <span className={`${styles.badge} ${selfState.kind === 'ready' ? styles.badgeOk : styles.badgeWarn}`}>
                    {selfState.kind === 'ready'
                      ? t('status_runnable')
                      : selfState.kind === 'dependency'
                        ? t('status_missingNamed', { names: selfState.missing.map((item) => item.label).join(t('sep')) })
                        : selfState.kind === 'upgrade'
                          ? t('status_needsUpgrade')
                          : selfState.kind === 'source'
                            ? t(`tree_${selfState.state === 'verifying' ? 'verifying' : selfState.state}`)
                            : t('status_checking')}
                  </span>
                  <button
                    type="button"
                    className={`${styles.button} ${selfState.kind === 'ready' ? styles.buttonPrimary : ''}`}
                    disabled={selfState.kind !== 'ready'}
                    data-testid="era-run-self-test"
                    onClick={() =>
                      void store.startSelfTest(name).then((created) => {
                        if (created !== null) {
                          memory.finishOnboarding(true)
                          memory.showPane('detail')
                        }
                      })
                    }
                  >
                    {t('runSelfTestOn', { name })}
                  </button>
                </div>
              ) : (
                <p className={styles.muted}>{t('selfTestNotListed')}</p>
              )}
              {next.kind === 'manual' && next.manual.length > 0 && (
                <>
                  <div className={styles.divider} />
                  <p className={styles.hint}>{t('manualNotebooksNote')}</p>
                  {next.manual.map((entry) => (
                    <ProjectRow key={entry.entry_id} entry={entry} open={openId === entry.entry_id} onToggle={() => setOpenId(openId === entry.entry_id ? null : entry.entry_id)} onCompose={() => undefined} t={t} />
                  ))}
                </>
              )}
            </div>
          </section>
        </>
      )}

      {/* On no machine and needed from none: there whenever the page is, whatever the machines are doing. */}
      <section className={styles.group} data-testid="era-projects-sample">
        <div className={styles.box}>
          <div className={styles.project}>
            <div className={`${styles.grow} ${styles.tiny}`}>
              <strong>{t('sampleTitle')}</strong>
              <small>{t('sampleWhat')}</small>
            </div>
            <span className={`${styles.badge} ${styles.badgeQuiet}`}>{t('sampleBadge')}</span>
            <button type="button" className={styles.button} onClick={openSample} data-testid="era-view-sample">
              {t('viewSample')}
            </button>
          </div>
        </div>
      </section>

      {machine !== null && catalog?.needsUpgrade !== true && (
        <details className={styles.details} open={helpOpen} onToggle={(event) => setHelpOpen(event.currentTarget.open)} data-testid="era-add-project">
          <summary>{t('howToAddProject')}</summary>
          <div className={styles.tiny}>
            <p>{t('addProjectText', { dir: entriesDir ?? (machine.kind === 'local' ? t('entriesDirLocal') : '~/era/entries') })}</p>
            <p className={styles.muted}>{t('projectNotListed', { command: 'era entries' })}</p>
            <pre className={`${styles.pre} ${styles.preScroll}`}>{EXAMPLE}</pre>
            <p className={styles.muted}>{t('addProjectRules')}</p>
            <div className={styles.row}>
              <button type="button" className={styles.button} onClick={recheck} disabled={checking}>
                {checking ? t('status_checking') : t('recheck')}
              </button>
            </div>
          </div>
        </details>
      )}

      <details className={styles.details} data-testid="era-legacy-tasks">
        <summary>{t('legacyTasksGroup')}</summary>
        <p className={styles.muted}>{t('legacyTasksNote')}</p>
        {name === null ? <p className={styles.muted}>{t('allMachinesOffline', { names: targets.filter((target) => !target.online).map((target) => target.name).join(t('sep')) })}</p> : <TasksPage {...props} targetName={name} />}
      </details>

      {refreshing !== null && name !== null && (
        <ConfirmDialog
          title={t('refreshVersionTitle')}
          what={t('refreshVersionWhat', { title: refreshing.title, name, files: (refreshing.source.changed ?? []).join(t('sep')) })}
          confirmLabel={t('refreshVersion')}
          cancelLabel={t('cancel')}
          onCancel={() => setRefreshing(null)}
          onConfirm={() => void refreshVersion()}
          testId="era-refresh-version-dialog"
        />
      )}
    </div>
  )
}
