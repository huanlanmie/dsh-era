/**
 * The read-only sample result: a finished run of the official regression example, laid out as the
 * panel shows any finished run — with numbers and files made up for the purpose, and said to be
 * so on the page.
 *
 * It ships with the plugin. It is on no machine and in no list: the store opens it by itself
 * (runstore.ts), nothing is asked of any service for it, and it is never written among the
 * user's runs. It shows what a result page holds — a metric with the file and the place each of
 * its numbers was read from, the result files, how the run was started — for someone whose
 * machine has only the self-test to run.
 */
import type { EntrySummary, FileContent, RunSummary, UpstreamRunDetail } from '../wire.ts'
import type { RunSource } from './reuse.ts'

/** The official example the sample is a run of (`entries/official-california-housing.json`). */
export const SAMPLE_ENTRY_ID = 'official-california-housing'
export const SAMPLE_RUN_ID = 'example-california-housing'

/** The public commit the official entries are pinned to. */
const COMMIT = '012c2d3957a3a6a249af2bbeeae53bbbd2182558'
/** Where the sample pretends its run folder was: `/example` is on nobody's machine. */
const RUN_DIR = '/example/runs/example-california-housing'
const PYTHON = '<python>'
const WHEN = {
  created: '2026-01-15T09:30:00+00:00',
  started: '2026-01-15T09:30:02+00:00',
  finished: '2026-01-15T09:41:37+00:00',
}

/** The best score so far after each round of the example. Round 0 is the first program, before the search began. */
const ROUNDS = [-0.72136, -0.61022, -0.61022, -0.55471, -0.55471, -0.53014, -0.51983, -0.51983, -0.49627, -0.49627, -0.49381]
const CREDENTIAL = { kind: 'env', label: 'Gemini API 密钥', name: 'GEMINI_API_KEY', path: '', present: true }

/** The progress file, as the official script writes it: one line, one object per round. */
export const SAMPLE_PROGRESS = `[${ROUNDS.map((score, iteration) => `{"iteration": ${iteration}, "best_score": ${score}}`).join(', ')}]`
export const SAMPLE_LOG = 'Preparing local validation split...\nEvaluating initial solution...\nInitial Score (Neg RMSE): -0.72136\nStarting Search...\n\nProgress saved to futs_progress.json\n\nBest Score: -0.49381\n'
/** The digest of `SAMPLE_PROGRESS` (sample.test.ts checks that it is). */
const PROGRESS_SHA = 'd83c525e34dc347129848b9340655f38c13504b9f5a61a350d17a47239a49c69'
const bytes = (text: string): number => new TextEncoder().encode(text).length

/** The files of the sample whose content can be looked at, by the path the page names them by. */
export const SAMPLE_FILES: Readonly<Record<string, string>> = {
  'results/futs_progress.json': SAMPLE_PROGRESS,
  'upstream.log': SAMPLE_LOG,
}

/** Whether the sample carries a file's content. */
export const hasSampleFile = (path: string): boolean => Object.hasOwn(SAMPLE_FILES, path)

/** One of the sample's files as `files.get` would answer it; null for a file the sample does not carry. */
export function sampleFile(path: string): FileContent | null {
  const content = hasSampleFile(path) ? SAMPLE_FILES[path] : undefined
  if (content === undefined) return null
  return { run_id: SAMPLE_RUN_ID, path, encoding: 'utf-8', content, size_bytes: bytes(content), truncated: false }
}

/** The sample as "用此配置新建" takes a run: made on no machine, so the page opens on the one it would use anyway. */
export function sampleSource(): RunSource {
  return { title: SAMPLE_ENTRY.title, target: '', at: WHEN.created, sample: true, run: SAMPLE_DETAIL }
}

/** The project as a machine lists it that has everything the example needs. */
export const SAMPLE_ENTRY: EntrySummary = {
  entry_id: SAMPLE_ENTRY_ID,
  title: '官方回归示例 playground_s3e1.py（加州房价）',
  summary: '',
  kind: 'script',
  launchable: true,
  ready: true,
  blockers: [],
  origin: 'builtin',
  file: '/example/entries/official-california-housing.json',
  source: { kind: 'official', commit: COMMIT, label: 'google-research/era', version: COMMIT.slice(0, 12) },
  root: '/example/google-research/era',
  launch: { cwd: '.', command: [PYTHON, 'implementation/playground_s3e1.py'], platforms: ['linux', 'darwin', 'windows'] },
  interpreter: PYTHON,
  inputs: [],
  prompt: { channel: 'builtin', input: '', note: '' },
  credential: CREDENTIAL,
  dependencies: [],
  outputs: { root: 'run://work/results' },
  artifacts: [{ id: 'progress', label: '逐轮进度', paths: ['futs_progress.json'] }],
  metrics: [{ id: 'best_neg_rmse', label: '最佳得分（负 RMSE，越大越好）', direction: 'max', unit: '' }],
  success: { exit_code: 0, files: ['futs_progress.json'] },
  manual: '',
}

export const SAMPLE_RUN: RunSummary = {
  run_id: SAMPLE_RUN_ID,
  task_id: SAMPLE_ENTRY_ID,
  label: '',
  state: 'completed',
  created_at: WHEN.created,
  updated_at: WHEN.finished,
  // An original entry reports no rounds and no candidates.
  iterations: null,
  candidates: null,
  best: null,
  current: null,
  baseline_value: null,
  highest: null,
  generator: '',
  error: null,
  source: 'upstream',
  entry_id: SAMPLE_ENTRY_ID,
  exit_code: 0,
}

const COMMAND = [PYTHON, 'implementation/playground_s3e1.py']
const PROCESS = { pid: 0, create_time: 0, command: COMMAND, cwd: `${RUN_DIR}/work`, interpreter: PYTHON, started_at: WHEN.started, finished_at: WHEN.finished, exit_code: 0 }

export const SAMPLE_DETAIL: UpstreamRunDetail = {
  run_id: SAMPLE_RUN_ID,
  entry_id: SAMPLE_ENTRY_ID,
  entry_title: SAMPLE_ENTRY.title,
  source: SAMPLE_ENTRY.source,
  origin: 'builtin',
  label: '',
  state: 'completed',
  created_at: WHEN.created,
  updated_at: WHEN.finished,
  started_at: WHEN.started,
  finished_at: WHEN.finished,
  exit_code: 0,
  error: null,
  failure: '',
  request_id: '',
  inputs: [],
  command: COMMAND,
  cwd: `${RUN_DIR}/work`,
  work_dir: `${RUN_DIR}/work`,
  output_dir: `${RUN_DIR}/results`,
  interpreter: PYTHON,
  credential: CREDENTIAL,
  source_check: { ok: true, commit: COMMIT, root_tree: '', entries: 5, mode_check: 'example data', problems: 0, report_path: 'source_check.json' },
  process: PROCESS,
  supervisor: { ...PROCESS, command: [PYTHON, '-m', 'era_runner.upstream_worker', '--run-dir', RUN_DIR], cwd: '', interpreter: '' },
  log_path: 'upstream.log',
  log_tail: SAMPLE_LOG,
  supervisor_log_tail: '',
  artifacts: [
    { path: 'upstream.log', size_bytes: bytes(SAMPLE_LOG) },
    { path: 'request.json', size_bytes: 520 },
    { path: 'plan.json', size_bytes: 1610 },
    { path: 'entry.json', size_bytes: 1875 },
    { path: 'source_check.json', size_bytes: 640 },
    { path: 'upstream.json', size_bytes: 189 },
    { path: 'supervisor.json', size_bytes: 207 },
    { path: 'launch.json', size_bytes: 430 },
    { path: 'process.json', size_bytes: 790 },
    { path: 'results/futs_progress.json', size_bytes: bytes(SAMPLE_PROGRESS) },
  ],
  artifacts_truncated: false,
  artifact_groups: { progress: ['results/futs_progress.json'] },
  metrics: [
    {
      id: 'best_neg_rmse',
      label: '最佳得分（负 RMSE，越大越好）',
      direction: 'max',
      unit: '',
      // The entry reads `/*/best_score` and keeps the highest: the last round, as the best so far only rises.
      value: ROUNDS[ROUNDS.length - 1] ?? null,
      values: ROUNDS.map((value, iteration) => ({ value, file: 'futs_progress.json', pointer: `/${iteration}/best_score`, sha256: PROGRESS_SHA, path: 'results/futs_progress.json' })),
      problem: '',
    },
  ],
}
