/**
 * Wire protocol shared by the host half and the browser half of dsh-era.
 *
 * It mirrors `python/src/era_runner/protocol/*` (pydantic); the contract document is
 * `docs/protocol.md`. Keep the three in sync.
 *
 * The browser half imports TYPES ONLY from this file (`import type { ... }`): zod is a host
 * dependency here, and type-only imports are erased from the client bundle.
 */
import { z } from 'zod'

// ---- primitives ---------------------------------------------------------------------------

export const RunState = z.enum(['queued', 'running', 'completed', 'failed', 'stopped'])
export const CandidateState = z.enum([
  'queued',
  'generating',
  'executing',
  'evaluating',
  'completed',
  'failed',
  'stopped',
])
export const Direction = z.enum(['max', 'min'])
export const ErrorCode = z.enum([
  'bad-request',
  'not-found',
  'forbidden',
  'method-error',
  'too-large',
  'task-not-ready',
  'entry-not-ready',
  'service-unavailable',
  'internal',
])

const NonNegativeInt = z.number().int().nonnegative()
const PositiveInt = z.number().int().positive()

export const ArtifactRef = z.object({
  kind: z.enum(['program', 'diff', 'log', 'config', 'checkpoint', 'eval', 'other']),
  path: z.string(),
  label: z.string(),
  size_bytes: NonNegativeInt.nullable(),
})

export const GuardVerdict = z.object({
  metric: z.string(),
  op: z.enum(['<=', '>=', '<', '>', '==']),
  value: z.number(),
  actual: z.number(),
  passed: z.boolean(),
  reason: z.string(),
})

// ---- events (one line of events.jsonl) ------------------------------------------------------

const EventEnvelope = {
  schema_version: z.literal(1),
  seq: PositiveInt,
  time: z.string().datetime({ offset: true }),
  run_id: z.string(),
}

const PuctEntry = z.object({
  candidate_id: z.string(),
  rank_score: z.number(),
  num_visits: NonNegativeInt,
  puct: z.number(),
})

/** Shared by `baseline.evaluated` and `candidate.evaluated`. */
const ScoredData = z.object({
  candidate_id: z.string(),
  iteration: NonNegativeInt,
  metrics: z.record(z.string(), z.number()),
  primary_metric: z.string(),
  primary_value: z.number(),
  search_score: z.number(),
  guards: z.array(GuardVerdict),
  cached: z.boolean(),
  duration_sec: z.number().nonnegative().nullable(),
  artifacts: z.array(ArtifactRef),
})

export const EventDto = z.discriminatedUnion('type', [
  z.object({
    ...EventEnvelope,
    type: z.literal('run.created'),
    data: z.object({
      task_id: z.string(),
      num_iterations: PositiveInt,
      c_puct: z.number(),
      era_commit: z.string(),
      generator: z.string(),
      config_hash: z.string(),
    }),
  }),
  z.object({ ...EventEnvelope, type: z.literal('baseline.evaluated'), data: ScoredData }),
  z.object({
    ...EventEnvelope,
    type: z.literal('iteration.started'),
    data: z.object({
      iteration: PositiveInt,
      parent_id: z.string(),
      num_nodes: PositiveInt,
      puct: z.array(PuctEntry),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('candidate.generated'),
    data: z.object({
      candidate_id: z.string(),
      iteration: PositiveInt,
      parent_id: z.string(),
      hypothesis: z.string(),
      changes: z.array(z.string()),
      program_hash: z.string(),
      model: z.string(),
      usage: z.record(z.string(), z.number().int()),
      attempt: PositiveInt,
      raw_response_path: z.string().nullable(),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('attempt.started'),
    data: z.object({
      candidate_id: z.string(),
      attempt_id: z.string(),
      stage: z.enum(['execute', 'evaluate']),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('attempt.progress'),
    data: z.object({
      candidate_id: z.string(),
      attempt_id: z.string(),
      epoch: PositiveInt.nullable(),
      epochs: PositiveInt.nullable(),
      completed: z.number().nonnegative().nullable(),
      total: z.number().nonnegative().nullable(),
      metrics: z.record(z.string(), z.number()),
      message: z.string(),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('attempt.finished'),
    data: z.object({
      candidate_id: z.string(),
      attempt_id: z.string(),
      stage: z.enum(['execute', 'evaluate']),
      exit_code: z.number().int().nullable(),
      duration_sec: z.number().nonnegative(),
    }),
  }),
  z.object({ ...EventEnvelope, type: z.literal('candidate.evaluated'), data: ScoredData }),
  z.object({
    ...EventEnvelope,
    type: z.literal('candidate.failed'),
    data: z.object({
      candidate_id: z.string(),
      iteration: PositiveInt,
      attempt_id: z.string().nullable(),
      stage: z.enum(['generate', 'execute', 'evaluate']),
      parent_id: z.string().nullable(),
      reason: z.string(),
      log_path: z.string().nullable(),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('iteration.completed'),
    data: z.object({
      iteration: PositiveInt,
      candidate_id: z.string(),
      best_id: z.string(),
      best_value: z.number(),
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('run.completed'),
    data: z.object({
      best_id: z.string(),
      best_value: z.number(),
      iterations_completed: NonNegativeInt,
    }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('run.stopped'),
    data: z.object({ reason: z.string(), by: z.enum(['user', 'system']) }),
  }),
  z.object({
    ...EventEnvelope,
    type: z.literal('run.error'),
    data: z.object({ message: z.string(), fatal: z.boolean() }),
  }),
])

export type EraEvent = z.infer<typeof EventDto>

// ---- API resources (bodies of the era-runner HTTP service) ----------------------------------

export const GpuInfo = z.object({
  index: NonNegativeInt,
  name: z.string(),
  memory_total_mb: NonNegativeInt,
  // Reported by nvidia-smi; absent when the query could not read them.
  memory_used_mb: NonNegativeInt.optional(),
  utilization_pct: NonNegativeInt.optional(),
})

export const HealthResponse = z.object({
  service: z.literal('era-runner'),
  version: z.string(),
  era_commit: z.string(),
  python: z.string(),
  tasks_dir: z.string(),
  runs_dir: z.string(),
  generator: z.string(),
  max_active_runs: NonNegativeInt,
  tasks: NonNegativeInt,
  gpus: z.array(GpuInfo),
  active_runs: NonNegativeInt,
  queued_runs: NonNegativeInt,
  hostname: z.string(),
  /** What the service can do beyond the plugin's own runs (e.g. 'entries'). Absent on an older
   * service: original-entry requests must not be sent to it. */
  capabilities: z.array(z.string()).optional(),
})

/** A task definition as JSON; the service writes it as task.yaml (the browser never parses YAML). */
export const TaskSpecJson = z.record(z.string(), z.unknown())

export const TaskImportRequest = z.object({
  task_id: z.string(),
  files: z.record(z.string(), z.string()),
  spec: TaskSpecJson.optional(),
  /** True for a copy pushed from another target: the service keeps it out of the user root. */
  sync: z.boolean().optional(),
})

export const TaskImportResponse = z.object({
  task_id: z.string(),
  hash: z.string(),
  files: NonNegativeInt,
  ready: z.boolean(),
  blockers: z.array(z.string()),
  // Git version of the saved task in the service's writable root (null without git).
  version: z.string().nullable(),
})

export const TaskFilesResponse = z.object({
  task_id: z.string(),
  files: z.record(z.string(), z.string()),
  hash: z.string(),
  /** task.yaml parsed; absent when it does not load. */
  spec: TaskSpecJson.nullable().optional(),
})

export const TargetKind = z.enum(['local', 'ssh', 'url'])

export const GuardLine = z.object({
  metric: z.string(),
  op: z.string(),
  value: z.number(),
  label: z.string(),
  locked: z.boolean(),
})

export const TaskSummary = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  primary_metric: z.string(),
  primary_label: z.string(),
  unit: z.string(),
  direction: Direction,
  ready: z.boolean(),
  blockers: z.array(z.string()),
  /** `builtin` (read-only, shipped with the app) or `user` (created in the dashboard). */
  source: z.string().optional(),
  /** Short git commit of the last save of a user task. */
  version: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  schema_version: z.number().int().optional(),
  /** How a candidate runs and is scored: the v2 template and evaluator kind, or the v1 adapter ids. */
  template: z.string().optional(),
  evaluator: z.string().optional(),
  archived: z.boolean().optional(),
  editable: z.string().optional(),
  entry_point: z.string().optional(),
  default_iterations: PositiveInt.nullable(),
  /** Same-budget reference value of the primary metric, when the task declares one. */
  baseline: z.number().nullable(),
  guards: z.array(GuardLine),
})

export const CreateRunRequest = z.object({
  task_id: z.string(),
  iterations: PositiveInt.optional(),
  label: z.string().optional(),
  // Environment variables for the WORKER process only (generator config such as ERA_LLM_MODEL);
  // the candidate program never sees them.
  env: z.record(z.string(), z.string()).optional(),
})

export const RunSummary = z.object({
  run_id: z.string(),
  task_id: z.string(),
  label: z.string(),
  state: RunState,
  created_at: z.string(),
  updated_at: z.string(),
  // total is 0 for a baseline-only run (a task validation).
  // null for an original-entry run: the entry does not report rounds or candidates ("未提供").
  iterations: z.object({ completed: NonNegativeInt, total: NonNegativeInt }).nullable().optional(),
  candidates: z
    .object({ completed: NonNegativeInt, failed: NonNegativeInt, running: NonNegativeInt })
    .nullable().optional(),
  best: z
    .object({
      candidate_id: z.string(),
      iteration: NonNegativeInt,
      value: z.number(),
      guards_passed: z.boolean(),
    })
    .nullable(),
  current: z
    .object({
      candidate_id: z.string(),
      iteration: PositiveInt,
      state: CandidateState,
      epoch: PositiveInt.nullable(),
      epochs: PositiveInt.nullable(),
    })
    .nullable(),
  /** The baseline's primary value (the dashed line on the chart). */
  baseline_value: z.number().nullable(),
  /** The completed candidate with the best raw primary value, guard lines ignored. */
  highest: z
    .object({
      candidate_id: z.string(),
      iteration: NonNegativeInt,
      value: z.number().nullable(),
      guards_passed: z.boolean(),
    })
    .nullable(),
  generator: z.string(),
  error: z.string().nullable(),
  // 'plugin': one of the plugin's own searches. 'upstream': an original entry launched as it is.
  // A stored record without the field is an old plugin run.
  source: z.enum(['plugin', 'upstream']).optional(),
  entry_id: z.string().nullable().optional(),
  exit_code: z.number().int().nullable().optional(),
})

export const EventsPage = z.object({
  run_id: z.string(),
  events: z.array(EventDto),
  last_seq: NonNegativeInt,
  next_seq: PositiveInt.nullable(),
})

const AttemptInfo = z.object({
  attempt_id: z.string(),
  exit_code: z.number().int().nullable(),
  duration_sec: z.number().nonnegative().nullable(),
  log_path: z.string().nullable(),
})

export const CandidateDetail = z.object({
  run_id: z.string(),
  candidate_id: z.string(),
  iteration: NonNegativeInt,
  parent_id: z.string().nullable(),
  state: CandidateState,
  hypothesis: z.string(),
  changes: z.array(z.string()),
  program: z.string(),
  /** File the candidate replaces in the run workspace (the task's `problem.editable[0]`). */
  program_path: z.string(),
  program_hash: z.string(),
  diff_vs_parent: z.string(),
  diff_vs_baseline: z.string(),
  metrics: z.record(z.string(), z.number()),
  primary_metric: z.string(),
  primary_value: z.number().nullable(),
  search_score: z.number().nullable(),
  guards: z.array(GuardVerdict),
  commit: z.string().nullable(),
  config: z.record(z.string(), z.unknown()),
  seed: NonNegativeInt.nullable(),
  attempts: z.array(AttemptInfo),
  artifacts: z.array(ArtifactRef),
  model: z.string(),
  cached: z.boolean(),
  /** Why a sentinel score was used (empty when the raw metric was used). */
  score_reason: z.string(),
  epoch: PositiveInt.nullable(),
  epochs: PositiveInt.nullable(),
  failure: z.object({ stage: z.string(), reason: z.string() }).nullable(),
  /** The last lines of the execution log; the file itself is available through files.get. */
  log_tail: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
})

export const CompareResult = z.object({
  run_id: z.string(),
  a: CandidateDetail,
  b: CandidateDetail,
  metric_deltas: z.record(z.string(), z.number()),
})

export const FileContent = z.object({
  run_id: z.string(),
  path: z.string(),
  encoding: z.enum(['utf-8', 'base64']),
  content: z.string(),
  size_bytes: NonNegativeInt,
  truncated: z.boolean(),
})

export const StopRunResponse = z.object({
  run_id: z.string(),
  accepted: z.boolean(),
  state: RunState,
})

// ---- original entries (sections 8 and 9 of the protocol) ---------------------------------------

/** One value of a start request. The rules are the same in `StartEntryRequest` (pydantic) and
 * both are tested against one sample file: `docs/contracts/entry-launch.samples.json`. */
export const InputValue = z.union([z.string(), z.number(), z.boolean()])

const InputId = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/)
const MAX_INPUTS = 64
const MAX_TEXT_BYTES = 1_048_576

/** UTF-8 bytes of a string (the unit both sides limit text by). */
function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length
}

/** Characters, not UTF-16 units: "😀" is one character on both sides. */
function characterLength(text: string): number {
  return Array.from(text).length
}

function overlongInput(inputs: unknown): string | undefined {
  if (typeof inputs !== 'object' || inputs === null) return undefined
  return Object.entries(inputs).find(([, value]) => typeof value === 'string' && utf8Length(value) > MAX_TEXT_BYTES)?.[0]
}

export const StartEntryRequest = z.strictObject({
  /** Keyed by the ids the entry declares. An id that is absent means "leave it to the entry's
   * default"; a value is passed on as given; '' is an explicit empty text. */
  inputs: z
    .record(InputId, InputValue)
    .refine((inputs) => Object.keys(inputs).length <= MAX_INPUTS, {
      message: `at most ${MAX_INPUTS} inputs`,
      path: ['inputs'],
    })
    .refine((inputs) => overlongInput(inputs) === undefined, {
      path: ['inputs'],
      error: (issue) => `input ${JSON.stringify(overlongInput(issue.input) ?? '')} is longer than ${MAX_TEXT_BYTES} bytes`,
    })
    .optional(),
  label: z.string().refine((label) => characterLength(label) <= 200, { message: 'String should have at most 200 characters' }).optional(),
  /** Makes a retried request return the run it started instead of starting another. */
  request_id: z.string().regex(/^(?:[A-Za-z0-9][A-Za-z0-9._-]{7,79})?$/).optional(),
})

export const EntrySourceView = z.object({
  kind: z.string(),
  commit: z.string().optional(),
  label: z.string(),
  /** The upstream commit (short) or the digest of a project entry's own files. */
  version: z.string(),
})

export const EntryLaunchView = z.object({
  cwd: z.string(),
  command: z.array(z.string()),
  platforms: z.array(z.string()),
})

export const EntryInputView = z.object({
  id: z.string(),
  label: z.string(),
  help: z.string(),
  type: z.enum(['int', 'number', 'text', 'choice', 'flag', 'file']),
  flag: z.string(),
  channel: z.enum(['argv', 'stdin', 'file']),
  required: z.boolean(),
  /** A hint only: the entry's own default, never sent unless the user types it. */
  default: z.union([z.string(), z.number(), z.boolean()]).nullable().optional(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  choices: z.array(z.string()),
  origin: z.string(),
})

export const EntryPromptView = z.object({
  /** 'builtin': the entry uses its own task text; argv / stdin / file: an input carries it. */
  channel: z.enum(['builtin', 'argv', 'stdin', 'file', 'none']),
  input: z.string(),
  note: z.string(),
})

export const EntryCredentialView = z.object({
  kind: z.string(),
  label: z.string(),
  // The variable name, or the file's path — never what it holds.
  name: z.string(),
  path: z.string(),
  present: z.boolean().nullable(),
})

export const EntryDependencyView = z.object({
  kind: z.string(),
  label: z.string(),
  ok: z.boolean(),
  detail: z.string(),
})

export const EntryOutputsView = z.object({
  root: z.string(),
})

export const EntryArtifactView = z.object({
  id: z.string(),
  label: z.string(),
  paths: z.array(z.string()),
})

export const EntryMetricView = z.object({
  id: z.string(),
  label: z.string(),
  direction: Direction,
  unit: z.string(),
})

export const EntrySuccessView = z.object({
  exit_code: z.number().int(),
  files: z.array(z.string()),
})

export const EntrySummary = z.object({
  entry_id: z.string(),
  title: z.string(),
  summary: z.string(),
  kind: z.string(),
  launchable: z.boolean(),
  ready: z.boolean(),
  blockers: z.array(z.string()),
  /** 'builtin' (shipped with the plugin) or 'user' (written on the machine). */
  origin: z.string(),
  file: z.string(),
  source: EntrySourceView,
  root: z.string(),
  launch: EntryLaunchView.nullable(),
  /** The interpreter the command runs with when it uses the service's; '' when the command
   * names its own. */
  interpreter: z.string(),
  inputs: z.array(EntryInputView),
  prompt: EntryPromptView,
  credential: EntryCredentialView.nullable(),
  dependencies: z.array(EntryDependencyView),
  outputs: EntryOutputsView,
  artifacts: z.array(EntryArtifactView),
  metrics: z.array(EntryMetricView),
  success: EntrySuccessView,
  manual: z.string(),
})

export const InputRecord = z.object({
  /** 'omitted', 'explicit' or 'empty' for what the user sent; 'service' for a value filled in
   * by the service. */
  state: z.enum(['omitted', 'explicit', 'empty', 'service']),
  id: z.string(),
  /** The value as submitted. */
  value: InputValue.nullable(),
  /** What reached the entry (the argument, or where the bytes were put). */
  delivered: z.string(),
  /** Digest of the bytes the entry received. */
  sha256: z.string(),
  size_bytes: NonNegativeInt.nullable(),
  source_path: z.string(),
})

export const ProcessInfo = z.object({
  pid: NonNegativeInt.nullable(),
  create_time: z.number().nullable(),
  command: z.array(z.string()),
  cwd: z.string(),
  interpreter: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  exit_code: z.number().int().nullable(),
})

export const SourceCheck = z.object({
  ok: z.boolean().nullable(),
  commit: z.string(),
  root_tree: z.string(),
  entries: NonNegativeInt,
  mode_check: z.string(),
  problems: NonNegativeInt,
  report_path: z.string(),
})

/** A file of the run. `path` is what `files.get` takes: relative to the run, with `results/…`
 * standing for the entry's output folder when it lies outside the run. */
export const UpstreamArtifact = z.object({
  path: z.string(),
  size_bytes: NonNegativeInt,
})

export const MetricSample = z.object({
  value: z.number(),
  file: z.string(),
  pointer: z.string(),
  sha256: z.string(),
  /** How `files.get` names the file; absent in the answer of a service that predates it. */
  path: z.string().optional(),
})

/** A number read from the entry's own output files; every value names the file and the place
 * it was read from. */
export const MetricValue = z.object({
  id: z.string(),
  label: z.string(),
  direction: Direction,
  unit: z.string(),
  value: z.number().nullable(),
  values: z.array(MetricSample),
  problem: z.string(),
})

export const UpstreamRunDetail = z.object({
  run_id: z.string(),
  entry_id: z.string(),
  entry_title: z.string(),
  source: EntrySourceView,
  origin: z.string(),
  label: z.string(),
  state: RunState,
  created_at: z.string(),
  updated_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  exit_code: z.number().int().nullable(),
  error: z.string().nullable(),
  // '' | 'cancelled' | 'stopped' | 'experiment' | 'no-result' | 'launch' | 'source-check' | 'interrupted'
  failure: z.string(),
  request_id: z.string(),
  inputs: z.array(InputRecord),
  /** The argv the entry was started with; a long or multi-line text is shown as its digest
   * (the text itself is in `inputs`). */
  command: z.array(z.string()),
  cwd: z.string(),
  work_dir: z.string(),
  output_dir: z.string(),
  /** The interpreter the command ran with when it used the service's; '' when the command
   * names its own. */
  interpreter: z.string(),
  credential: EntryCredentialView.nullable(),
  source_check: SourceCheck.nullable(),
  process: ProcessInfo,
  supervisor: ProcessInfo,
  log_path: z.string(),
  log_tail: z.string(),
  /** The last lines of the service's own log of the run; empty unless something went wrong on
   * this side (a supervisor that could not even start). */
  supervisor_log_tail: z.string(),
  artifacts: z.array(UpstreamArtifact),
  artifacts_truncated: z.boolean(),
  /** What the entry declared, by group, with the files each group matched. */
  artifact_groups: z.record(z.string(), z.array(z.string())),
  metrics: z.array(MetricValue),
})

export const ErrorResponse = z.object({
  code: ErrorCode,
  message: z.string(),
})

// ---- settings (edited in the dashboard, persisted by the host half) ------------------------------

/** One execution target as the dashboard edits it. */
export const TargetConfig = z.object({
  name: z.string().min(1).max(80),
  kind: z.enum(['local', 'ssh', 'url']),
  /** Base URL of the ERA service as the HOST half reaches it (for ssh: the local tunnel port). */
  serviceUrl: z.string().min(1),
  // kind `ssh`
  sshHost: z.string(),
  remotePort: z.number().int().min(1).max(65_535),
  localPort: z.number().int().min(1024).max(65_535),
  sshArgs: z.array(z.string()),
  /** key (default): the user's ssh setup. password: answered through an askpass helper of the host. */
  auth: z.enum(['key', 'password']).optional(),
  /** The password itself; only ever sent by the browser to store it, never sent back. */
  password: z.string().max(4096).optional(),
  /** Whether a typed password is kept in the settings file (default) or only for this session. */
  savePassword: z.boolean().optional(),
  // kind `local`: where the plugin starts the service itself
  pythonBin: z.string(),
  tasksDir: z.string(),
  userTasksDir: z.string(),
  runsDir: z.string(),
  logDir: z.string(),
})

/** Where child programs come from, and (for a model) which one. */
export const GeneratorSettings = z.object({
  kind: z.enum(['openai', 'scripted']),
  model: z.string(),
  baseUrl: z.string(),
  /** Name of the environment variable that holds the API key. */
  apiKeyEnv: z.string().min(1),
  /** The key itself when the user chose to store it in the settings file (never shown again). */
  apiKey: z.string(),
  temperature: z.number().min(0).max(2),
  scriptedPrograms: z.string(),
})

export const EraSettings = z.object({
  pollMs: z.number().int().min(500).max(60_000),
  tokenEnv: z.string(),
  toolsEnabled: z.boolean(),
  defaultTarget: z.string(),
  generator: GeneratorSettings,
  targets: z.array(TargetConfig).max(32),
})

/** A full target definition for "test this before saving it" and for deployment. */
export const TargetDraft = TargetConfig
/** The same, for looking up folders: "this machine" is a draft with no name. */
export const FolderTargetDraft = TargetConfig.extend({ name: z.string().max(80) })

export const TargetTestReport = z.object({
  /** The ssh login itself worked in batch mode (no password prompt). */
  sshOk: z.boolean(),
  sshDetail: z.string(),
  /** The ERA service answered its health check on the target. */
  serviceOk: z.boolean(),
  health: HealthResponse.nullable(),
  versionMatches: z.boolean().nullable(),
  messages: z.array(z.string()),
  /** The server's host key when it was met for the first time (not trusted until the user says so). */
  hostKey: z.object({ line: z.string(), fingerprint: z.string() }).nullable().optional(),
})

export const DeployJob = z.object({ jobId: z.string() })

export const JobLog = z.object({
  lines: z.array(z.string()),
  done: z.boolean(),
  ok: z.boolean().nullable(),
  exitCode: z.number().int().nullable(),
  /** Cursor for the next poll. */
  until: z.number().int().nonnegative(),
})

export const ModelTestReport = z.object({
  ok: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  message: z.string(),
})

export const TaskSaveResult = z.object({
  result: TaskImportResponse,
  synced: z.array(z.object({ target: z.string(), ok: z.boolean(), error: z.string().nullable() })),
})

export const TargetInfo = z.object({
  name: z.string(),
  kind: TargetKind,
  online: z.boolean(),
  /** The last connection problem, if any (shown in the server list). */
  detail: z.string().nullable(),
})

/** One target as the host manages it: the config facts plus what it last learned about the service. */
export const TargetStatus = TargetInfo.extend({ health: HealthResponse.nullable() })

/** The folders a target uses when its own fields are left empty (for the form's hints). */
export const TargetDefaults = z.object({
  tasksDir: z.string(),
  userTasksDir: z.string(),
  syncedTasksDir: z.string(),
  runsDir: z.string(),
  logDir: z.string(),
})

// ---- folders (the directory picker) ----------------------------------------------------------

export const FsEntry = z.object({
  name: z.string(),
  path: z.string(),
  kind: z.enum(['dir', 'file']),
  size: NonNegativeInt.nullable().optional(),
})

export const FsListing = z.object({
  path: z.string(),
  parent: z.string().nullable(),
  home: z.string(),
  entries: z.array(FsEntry),
  truncated: z.boolean().default(false),
})

/** What the browser half may see of a target: whether a password is held, never the password. */
export const TargetView = TargetConfig.extend({ password: z.never().optional(), hasPassword: z.boolean().optional() })

export const ClientConfig = z.object({
  pollMs: z.number().int().positive(),
  defaultTarget: z.string().nullable(),
  targets: z.array(TargetStatus),
})

/** What the browser half may see: the settings plus where the key comes from, never the key. */
export const EraSettingsView = EraSettings.extend({
  generator: GeneratorSettings.extend({ apiKey: z.never().optional() }),
  targets: z.array(TargetView),
  apiKeyStored: z.boolean(),
  apiKeyFromEnv: z.boolean(),
})

// ---- host route: POST /era/api/<method> --------------------------------------------------------

/** Route prefix the host half registers on the DSH web server (same as the service's own prefix). */
export const ERA_API_PREFIX = '/era/api'

export const ERA_METHODS = [
  'client.config',
  'settings.get',
  'settings.update',
  'targets.defaults',
  'targets.trust',
  'fs.list',
  'fs.mkdir',
  'health',
  'targets.test',
  'targets.deploy',
  'targets.log',
  'model.test',
  'tasks.list',
  'tasks.save',
  'tasks.files',
  'tasks.delete',
  'tasks.validate',
  'runs.create',
  'runs.list',
  'runs.get',
  'runs.events',
  'candidates.get',
  'candidates.compare',
  'files.get',
  'runs.stop',
  // Original entries: listed and started as they are (never through runs.create).
  'entries.list',
  'entries.start',
  'runs.upstream',
] as const

export type EraMethod = (typeof ERA_METHODS)[number]

const RunId = z.string().min(1).max(200).regex(/^[A-Za-z0-9._-]+$/)
const CandidateId = z.string().min(1).max(80)
const TargetName = z.string().min(1).max(80)
const TaskId = z.string().min(1).max(80)
const EntryId = z.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9.-]*$/)
const BundleFiles = z.record(z.string().min(1).max(500), z.string())

/** A settings patch: only the fields present are changed (nested objects are replaced whole). */
export const SettingsPatch = z.object({
  pollMs: z.number().int().min(500).max(60_000).optional(),
  tokenEnv: z.string().optional(),
  toolsEnabled: z.boolean().optional(),
  defaultTarget: z.string().optional(),
  // Any generator field may be sent alone; the host merges it into the stored generator.
  generator: GeneratorSettings.partial().optional(),
  targets: z.array(TargetConfig).max(32).optional(),
})

/**
 * `params` of each host-route method, validated on the host before anything reaches the service.
 * Every service-backed method carries an optional `target`: the execution target the call goes to
 * (omitted = the default target).
 */
export const EraParamSchemas = {
  'client.config': z.strictObject({}),
  'settings.get': z.strictObject({}),
  'settings.update': z.strictObject({
    patch: SettingsPatch,
    // undefined = keep the stored key, '' = forget it, anything else = store it.
    apiKey: z.string().max(4096).optional(),
    // Passwords typed in the form, by target name: '' forgets, a target left out keeps its password.
    passwords: z.record(z.string(), z.string().max(4096)).optional(),
  }),
  // Where a target keeps things when its fields are empty; the form shows these as hints.
  'targets.defaults': z.strictObject({ target: FolderTargetDraft }),
  // Records a server's host key the user decided to trust (first contact with a server).
  'targets.trust': z.strictObject({ host: z.string().min(1), port: z.number().int().min(1).max(65_535).optional(), key: z.string().min(1) }),
  // The directory picker: a target by name (online: through its service, else over ssh or locally),
  // or a draft for a server that is not saved yet.
  'fs.list': z.strictObject({
    target: TargetName.optional(),
    draft: FolderTargetDraft.optional(),
    path: z.string().min(1).max(4096),
    files: z.boolean().optional(),
  }),
  'fs.mkdir': z.strictObject({
    target: TargetName.optional(),
    draft: FolderTargetDraft.optional(),
    path: z.string().min(1).max(4096),
  }),
  health: z.strictObject({ target: TargetName.optional() }),
  'targets.test': z.strictObject({ target: TargetDraft }),
  'targets.deploy': z.strictObject({ target: TargetDraft }),
  'targets.log': z.strictObject({ jobId: z.string(), since: z.number().int().nonnegative().optional() }),
  'model.test': z.strictObject({
    model: z.string().min(1),
    baseUrl: z.string().min(1),
    apiKeyEnv: z.string().min(1),
    // An unsaved key typed in the form is tested without being stored.
    apiKey: z.string().max(4096).optional(),
  }),
  'tasks.list': z.strictObject({ target: TargetName.optional() }),
  'tasks.save': z.strictObject({ taskId: TaskId, files: BundleFiles, spec: TaskSpecJson.optional() }),
  'tasks.files': z.strictObject({ taskId: TaskId, target: TargetName.optional() }),
  'tasks.delete': z.strictObject({ taskId: TaskId }),
  'tasks.validate': z.strictObject({ taskId: TaskId, target: TargetName.optional() }),
  'runs.create': z.strictObject({ body: CreateRunRequest, target: TargetName.optional() }),
  'runs.list': z.strictObject({ target: TargetName.optional() }),
  'runs.get': z.strictObject({ runId: RunId, target: TargetName.optional() }),
  'runs.events': z.strictObject({
    runId: RunId,
    since: z.number().int().nonnegative().optional(),
    limit: z.number().int().min(1).max(5000).optional(),
    target: TargetName.optional(),
  }),
  'candidates.get': z.strictObject({ runId: RunId, candidateId: CandidateId, target: TargetName.optional() }),
  'candidates.compare': z.strictObject({
    runId: RunId,
    a: CandidateId,
    b: CandidateId,
    target: TargetName.optional(),
  }),
  'files.get': z.strictObject({
    runId: RunId,
    path: z.string().min(1).max(1000),
    maxBytes: z.number().int().min(1).max(8_388_608).optional(),
    target: TargetName.optional(),
  }),
  'runs.stop': z.strictObject({ runId: RunId, target: TargetName.optional() }),
  // The entries of one execution target, with what is true of each there.
  'entries.list': z.strictObject({ target: TargetName.optional() }),
  // Starts an entry as it is: only what the entry declared may be in `body`. The model, the
  // budget and the guard lines are the entry's own business, so `body` is a strict object.
  'entries.start': z.strictObject({ entryId: EntryId, body: StartEntryRequest, target: TargetName.optional() }),
  'runs.upstream': z.strictObject({ runId: RunId, target: TargetName.optional() }),
} as const satisfies Record<EraMethod, z.ZodType>

export type EraParams = { [M in EraMethod]: z.infer<(typeof EraParamSchemas)[M]> }

/** Request body; the method itself is the last path segment. */
export const EraRequestBody = z.object({ params: z.record(z.string(), z.unknown()) })

/** Response envelope of every method (D5). */
export const EraEnvelope = z.union([
  z.object({ ok: z.literal(true), value: z.unknown() }),
  z.object({ ok: z.literal(false), error: ErrorResponse }),
])

export interface EraResults {
  'client.config': ClientConfig
  'settings.get': EraSettingsView
  'settings.update': EraSettingsView
  'targets.defaults': TargetDefaults
  'targets.trust': { trusted: boolean; fingerprint: string }
  'fs.list': FsListing
  'fs.mkdir': { path: string }
  health: HealthResponse
  'targets.test': TargetTestReport
  'targets.deploy': DeployJob
  'targets.log': JobLog
  'model.test': ModelTestReport
  'tasks.list': TaskSummary[]
  'tasks.save': TaskSaveResult
  'tasks.files': TaskFilesResponse
  'tasks.delete': { deleted: boolean }
  'tasks.validate': RunSummary
  'runs.create': RunSummary
  'runs.list': RunSummary[]
  'runs.get': RunSummary
  'runs.events': EventsPage
  'candidates.get': CandidateDetail
  'candidates.compare': CompareResult
  'files.get': FileContent
  'runs.stop': StopRunResponse
  'entries.list': EntrySummary[]
  'entries.start': RunSummary
  'runs.upstream': UpstreamRunDetail
}

// ---- exported types --------------------------------------------------------------------------

export type RunState = z.infer<typeof RunState>
export type CandidateState = z.infer<typeof CandidateState>
export type Direction = z.infer<typeof Direction>
export type ErrorCode = z.infer<typeof ErrorCode>
export type ArtifactRef = z.infer<typeof ArtifactRef>
export type GuardVerdict = z.infer<typeof GuardVerdict>
export type HealthResponse = z.infer<typeof HealthResponse>
export type TaskSummary = z.infer<typeof TaskSummary>
export type CreateRunRequest = z.infer<typeof CreateRunRequest>
export type RunSummary = z.infer<typeof RunSummary>
export type EventsPage = z.infer<typeof EventsPage>
export type CandidateDetail = z.infer<typeof CandidateDetail>
export type CompareResult = z.infer<typeof CompareResult>
export type FileContent = z.infer<typeof FileContent>
export type StopRunResponse = z.infer<typeof StopRunResponse>
export type ErrorResponse = z.infer<typeof ErrorResponse>
export type EraRequestBody = z.infer<typeof EraRequestBody>
export type EraEnvelope = z.infer<typeof EraEnvelope>
export type GpuInfo = z.infer<typeof GpuInfo>
export type TargetKind = z.infer<typeof TargetKind>
export type TargetInfo = z.infer<typeof TargetInfo>
export type TargetConfig = z.infer<typeof TargetConfig>
export type TargetDraft = z.infer<typeof TargetDraft>
export type GeneratorSettings = z.infer<typeof GeneratorSettings>
export type EraSettings = z.infer<typeof EraSettings>
export type EraSettingsView = z.infer<typeof EraSettingsView>
export type SettingsPatch = z.infer<typeof SettingsPatch>
export type TargetTestReport = z.infer<typeof TargetTestReport>
export type JobLog = z.infer<typeof JobLog>
export type ModelTestReport = z.infer<typeof ModelTestReport>
export type TaskSaveResult = z.infer<typeof TaskSaveResult>
export type TaskImportRequest = z.infer<typeof TaskImportRequest>
export type TaskImportResponse = z.infer<typeof TaskImportResponse>
export type TaskFilesResponse = z.infer<typeof TaskFilesResponse>
export type TargetDefaults = z.infer<typeof TargetDefaults>
export type InputValue = z.infer<typeof InputValue>
export type StartEntryRequest = z.infer<typeof StartEntryRequest>
export type EntrySourceView = z.infer<typeof EntrySourceView>
export type EntryInputView = z.infer<typeof EntryInputView>
export type EntryPromptView = z.infer<typeof EntryPromptView>
export type EntryCredentialView = z.infer<typeof EntryCredentialView>
export type EntryDependencyView = z.infer<typeof EntryDependencyView>
export type EntryMetricView = z.infer<typeof EntryMetricView>
export type EntrySummary = z.infer<typeof EntrySummary>
export type InputRecord = z.infer<typeof InputRecord>
export type ProcessInfo = z.infer<typeof ProcessInfo>
export type SourceCheck = z.infer<typeof SourceCheck>
export type UpstreamArtifact = z.infer<typeof UpstreamArtifact>
export type MetricSample = z.infer<typeof MetricSample>
export type MetricValue = z.infer<typeof MetricValue>
export type UpstreamRunDetail = z.infer<typeof UpstreamRunDetail>
export type FsEntry = z.infer<typeof FsEntry>
export type FsListing = z.infer<typeof FsListing>
export type TargetView = z.infer<typeof TargetView>
export type TaskSpecJson = z.infer<typeof TaskSpecJson>
export type ClientConfig = z.infer<typeof ClientConfig>
export type DeployJob = z.infer<typeof DeployJob>
export type TargetStatus = z.infer<typeof TargetStatus>
