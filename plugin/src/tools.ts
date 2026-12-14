/**
 * Model-facing tools (D7). v1 tools are read-only: starting or stopping a run happens on the
 * dashboard only, because a run can occupy a GPU for many hours.
 *
 * Conventions (DSH plugin-development guide §3): parameters are validated before `execute`;
 * `execute` returns one canonical JSON value while `render` is a separate text projection;
 * `exec.signal` is honored; presenters are pure functions (they run again on log replay).
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-tools'
import type { EraClient } from './era-client.ts'
import type { RunSummary, UpstreamRunDetail } from './wire.ts'
import { candidateIdForIteration, emptyView, foldEvents, type CandidateRow } from './viewmodel.ts'

/** Program text carried for the diff card, per side. */
const MAX_DIFF_CHARS = 40_000

/** The model-facing tools this plugin registers (all read-only, D7). */
export const ERA_TOOL_NAMES = [
  'era_list_runs',
  'era_get_run',
  'era_get_candidate',
  'era_compare_candidates',
  'era_get_upstream_run',
] as const

/** Required nullable outputs: the DSL marks requiredness with `required: true` on each property. */
const NullableString = { oneOf: [{ type: 'string' }, { type: 'null' }], required: true } as const
const NullableNumber = { oneOf: [{ type: 'number' }, { type: 'null' }], required: true } as const
const NullableInteger = { oneOf: [{ type: 'integer' }, { type: 'null' }], required: true } as const
const NullableBoolean = { oneOf: [{ type: 'boolean' }, { type: 'null' }], required: true } as const

const RUN_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    run_id: { type: 'string', required: true },
    task_id: { type: 'string', required: true },
    label: { type: 'string', required: true },
    state: { type: 'string', required: true, description: 'running | completed | failed | stopped' },
    /** 'plugin': one of the plugin's own tree searches. 'upstream': an original entry launched as
     * it is; it reports no rounds or candidates, only how it ended and what it wrote. */
    source: { type: 'string', required: true, description: "'plugin' (a tree search of this plugin) or 'upstream' (an original entry)" },
    entry_id: NullableString,
    iterations_done: NullableInteger,
    iterations_total: NullableInteger,
    best_candidate_id: NullableString,
    best_value: NullableNumber,
    created_at: NullableString,
  },
} as const

const CANDIDATE_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    candidate_id: { type: 'string', required: true },
    iteration: { type: 'integer', required: true },
    parent_id: NullableString,
    state: { type: 'string', required: true },
    hypothesis: { type: 'string', required: true },
    primary_value: NullableNumber,
    guards_passed: NullableBoolean,
  },
} as const

const GUARD_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    metric: { type: 'string', required: true },
    op: { type: 'string', required: true },
    value: { type: 'number', required: true },
    actual: { type: 'number', required: true },
    passed: { type: 'boolean', required: true },
    reason: { type: 'string', required: true },
  },
} as const

const ARTIFACT_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    kind: { type: 'string', required: true },
    path: { type: 'string', required: true },
    label: { type: 'string', required: true },
  },
} as const

const METRIC_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string', required: true },
    value: { type: 'number', required: true },
  },
} as const

type RunRow = {
  run_id: string
  task_id: string
  label: string
  state: string
  source: 'plugin' | 'upstream'
  entry_id: string | null
  iterations_done: number | null
  iterations_total: number | null
  best_candidate_id: string | null
  best_value: number | null
  created_at: string | null
}

/** One input of an original run as it was handed to the entry. */
const SUBMITTED_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    state: { type: 'string', required: true, description: 'omitted (the entry used its default) | explicit | empty | service' },
    value: NullableString,
    delivered: { type: 'string', required: true },
    sha256: { type: 'string', required: true, description: 'Of the bytes a file input delivered; empty when there were none.' },
  },
} as const

/** A number the entry exported, with every place it was read from. */
const EXPORTED_METRIC_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    label: { type: 'string', required: true },
    direction: { type: 'string', required: true, description: 'max | min: which way is better, as the entry says' },
    value: NullableNumber,
    sources: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          value: { type: 'number', required: true },
          file: { type: 'string', required: true },
          pointer: { type: 'string', required: true },
          sha256: { type: 'string', required: true },
        },
      },
    },
    problem: { type: 'string', required: true },
  },
} as const

const EXPORTED_FILE_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    path: { type: 'string', required: true },
    size_bytes: { type: 'integer', required: true },
  },
} as const

/** "3/5" rounds of a search; an original entry reports none, and the text says so. */
function roundsOf(row: Pick<RunRow, 'iterations_done' | 'iterations_total'>): string {
  return row.iterations_done === null || row.iterations_total === null
    ? 'not reported (original entry)'
    : `${row.iterations_done}/${row.iterations_total}`
}

type CandidateToolRow = {
  candidate_id: string
  iteration: number
  parent_id: string | null
  state: string
  hypothesis: string
  primary_value: number | null
  guards_passed: boolean | null
}

type DiffText = { path: string; oldText: string; newText: string }
/** Persisted with the tool result so the diff card can be rebuilt on log replay. */
type DiffMeta = { title: string; diffs: DiffText[] }

function toRunRow(run: RunSummary): RunRow {
  return {
    run_id: run.run_id,
    task_id: run.task_id,
    label: run.label,
    state: run.state,
    source: run.source ?? 'plugin', // a stored record without the field is an old plugin run
    entry_id: run.entry_id ?? null,
    iterations_done: run.iterations?.completed ?? null,
    iterations_total: run.iterations?.total ?? null,
    best_candidate_id: run.best?.candidate_id ?? null,
    best_value: run.best?.value ?? null,
    created_at: run.created_at,
  }
}

function toCandidateRow(row: CandidateRow): CandidateToolRow {
  return {
    candidate_id: row.candidateId,
    iteration: row.iteration,
    parent_id: row.parentId,
    state: row.state,
    hypothesis: row.hypothesis,
    primary_value: row.value,
    guards_passed: row.guardsPassed,
  }
}

function fmt(value: number | null): string {
  return value === null ? '-' : Number(value.toPrecision(5)).toString()
}

function signed(value: number | null): string {
  if (value === null) return '-'
  const text = fmt(value)
  return value > 0 ? `+${text}` : text
}

function requireClient(client: () => EraClient | undefined): EraClient {
  const found = client()
  if (found === undefined) throw new Error('the ERA service is not available (check the dsh-era configuration)')
  return found
}

function clip(text: string): { text: string; truncated: boolean } {
  return text.length > MAX_DIFF_CHARS ? { text: text.slice(0, MAX_DIFF_CHARS), truncated: true } : { text, truncated: false }
}

/** The candidate with the highest search score among those passing every guard line (the search score is "larger is better" for both directions). */
function bestWithinGuards(rows: readonly CandidateRow[]): CandidateRow | null {
  let best: CandidateRow | null = null
  for (const row of rows) {
    if (row.state !== 'completed' || row.guardsPassed !== true || row.searchScore === null) continue
    if (best === null || row.searchScore > (best.searchScore ?? -Infinity)) best = row
  }
  return best
}

/**
 * Registers the ERA tools on the tool registry of `ctx` (a context where `tools` is available) and
 * returns the disposer that unregisters them.
 *
 * Every tool is `host: 'independent'`: it reads the ERA target the plugin picks (the dashboard's
 * default, or the one chosen there), not the machine the session runs on, so it answers under any
 * execution-host selection.
 */
export function registerEraTools(ctx: Context, client: () => EraClient | undefined): () => void {
  const disposers: Array<() => void> = []
  const register = (tool: ReturnType<typeof defineTool>): void => {
    disposers.push(ctx.tools.register(tool))
  }

  register(defineTool({
    name: 'era_list_runs',
    host: 'independent',
    description:
      'List ERA experiment runs (Flat UCB tree searches) with their state, round progress and best candidate. '
      + 'Use it to find a run id before asking about candidates.',
    parameters: {},
    output: {
      schema: { type: 'array', items: RUN_ROW },
      render: (_args, value) => [{
        type: 'text',
        text: value.length === 0
          ? 'No ERA runs.'
          : value.map((r) => `• ${r.run_id} [${r.state}] task=${r.task_id}${r.source === 'upstream' ? ' (original entry)' : ''} rounds ${roundsOf(r)} best=${r.best_candidate_id ?? '-'} value=${fmt(r.best_value)}`).join('\n'),
      }],
    },
    async execute(_args, exec) {
      exec.signal.throwIfAborted()
      return (await requireClient(client).listRuns()).map(toRunRow)
    },
  }))

  register(defineTool({
    name: 'era_get_run',
    host: 'independent',
    description:
      'Get one ERA run: progress, the best candidates, and the candidate table by round '
      + '(state, parent, hypothesis, primary metric, guard-line verdict).',
    parameters: {
      runId: { type: 'string', required: true, description: 'Run id from era_list_runs.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ...RUN_ROW.properties,
          candidates_done: NullableInteger,
          candidates_failed: NullableInteger,
          best_within_guards: NullableString,
          candidates: { type: 'array', required: true, items: CANDIDATE_ROW },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `Run ${value.run_id} [${value.state}] task=${value.task_id} rounds ${roundsOf(value)}`,
          ...(value.source === 'upstream'
            ? ['an original entry: it has no rounds or candidates; its log, results and metrics are in era_get_upstream_run']
            : []),
          `best candidate: ${value.best_candidate_id ?? '-'} (value ${fmt(value.best_value)}); best within guard lines: ${value.best_within_guards ?? '-'}`,
          ...value.candidates.map((c) => `  ${c.candidate_id} round ${c.iteration} ← ${c.parent_id ?? 'baseline'} [${c.state}] value=${fmt(c.primary_value)}${c.guards_passed === false ? ' GUARD VIOLATED' : ''} :: ${c.hypothesis}`),
        ].join('\n'),
      }],
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const api = requireClient(client)
      const run = await api.getRun(args.runId)
      if (run.source === 'upstream') {
        // An original entry reports no rounds or candidates, and writes no event log.
        return { ...toRunRow(run), candidates_done: null, candidates_failed: null, best_within_guards: null, candidates: [] }
      }
      const view = foldEvents(emptyView(), (await api.getEvents(args.runId, 0, 5000)).events)
      return {
        ...toRunRow(run),
        candidates_done: run.candidates?.completed ?? null,
        candidates_failed: run.candidates?.failed ?? null,
        best_within_guards: bestWithinGuards(view.rows)?.candidateId ?? null,
        candidates: view.rows.map(toCandidateRow),
      }
    },
  }))

  register(defineTool({
    name: 'era_get_candidate',
    host: 'independent',
    description:
      'Get one candidate of an ERA run, by candidate id ("C04") or by round number (4). Returns the research '
      + 'hypothesis, the code diff against its parent, raw metrics with guard-line verdicts, and artifact paths. '
      + 'Answers questions such as "what changed in round 4".',
    parameters: {
      runId: { type: 'string', required: true, description: 'Run id from era_list_runs.' },
      candidateId: { type: 'string', description: 'Candidate id such as "C04".' },
      iteration: { type: 'integer', description: 'Round number instead of a candidate id (round N is candidate C0N).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          run_id: { type: 'string', required: true },
          candidate_id: { type: 'string', required: true },
          iteration: { type: 'integer', required: true },
          parent_id: NullableString,
          state: { type: 'string', required: true },
          hypothesis: { type: 'string', required: true },
          // `required` marks object properties only; array items take a plain value schema.
          changes: { type: 'array', required: true, items: { type: 'string' } },
          metrics: { type: 'array', required: true, items: METRIC_ROW },
          primary_metric: { type: 'string', required: true },
          primary_value: NullableNumber,
          guards_passed: NullableBoolean,
          guards: { type: 'array', required: true, items: GUARD_ROW },
          diff_vs_parent: { type: 'string', required: true, description: 'Unified diff of the candidate against its parent.' },
          artifacts: { type: 'array', required: true, items: ARTIFACT_ROW },
          // Program texts carried for the diff card; long programs are clipped.
          program_path: { type: 'string', required: true },
          old_text: { type: 'string', required: true },
          new_text: { type: 'string', required: true },
          diff_truncated: { type: 'boolean', required: true },
        },
      },
      // The card is a pure projection of this meta, so it survives log replay (presenters never see the value).
      presentationMeta: (_args, value): DiffMeta => ({
        title: `${value.candidate_id} vs ${value.parent_id ?? 'baseline'}`,
        diffs: [{ path: value.program_path, oldText: value.old_text, newText: value.new_text }],
      }),
      render: (_args, value) => [{
        type: 'text',
        text: [
          `${value.candidate_id} (round ${value.iteration}, parent ${value.parent_id ?? 'baseline'}) [${value.state}]`,
          `hypothesis: ${value.hypothesis}`,
          ...value.changes.map((change) => `  - ${change}`),
          `metrics: ${value.metrics.map((m) => `${m.name}=${fmt(m.value)}`).join(', ')}`,
          ...value.guards.map((g) => `guard ${g.metric} ${g.op} ${g.value}: ${g.passed ? 'ok' : 'VIOLATED'} (${g.reason})`),
          value.diff_truncated ? 'diff: too long to show here; open the candidate in the ERA dashboard' : `diff:\n${value.diff_vs_parent}`,
        ].join('\n'),
      }],
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const api = requireClient(client)
      const candidateId = args.candidateId ?? (args.iteration !== undefined ? candidateIdForIteration(args.iteration) : undefined)
      if (candidateId === undefined) throw new Error('pass either candidateId or iteration')
      const candidate = await api.getCandidate(args.runId, candidateId)
      exec.signal.throwIfAborted()
      const parent = candidate.parent_id ? await api.getCandidate(args.runId, candidate.parent_id) : undefined
      const oldText = clip(parent?.program ?? '')
      const newText = clip(candidate.program)
      return {
        run_id: candidate.run_id,
        candidate_id: candidate.candidate_id,
        iteration: candidate.iteration,
        parent_id: candidate.parent_id,
        state: candidate.state,
        hypothesis: candidate.hypothesis,
        changes: candidate.changes,
        metrics: Object.entries(candidate.metrics).map(([name, value]) => ({ name, value })),
        primary_metric: candidate.primary_metric,
        primary_value: candidate.primary_value,
        guards_passed: candidate.guards.length === 0 ? null : candidate.guards.every((g) => g.passed),
        guards: candidate.guards.map((g) => ({
          metric: g.metric,
          op: g.op,
          value: g.value,
          actual: g.actual,
          passed: g.passed,
          reason: g.reason,
        })),
        diff_vs_parent: candidate.diff_vs_parent,
        artifacts: candidate.artifacts.map((a) => ({ kind: a.kind, path: a.path, label: a.label })),
        program_path: candidate.program_path,
        old_text: oldText.text,
        new_text: newText.text,
        diff_truncated: oldText.truncated || newText.truncated,
      }
    },
    presentResult: (_args, result) => {
      const meta = result.meta as DiffMeta | undefined
      if (meta === undefined || meta.diffs.length === 0) return undefined
      return { card: 'diff', title: meta.title, diffs: meta.diffs }
    },
  }))

  register(defineTool({
    name: 'era_compare_candidates',
    host: 'independent',
    description: 'Compare two candidates of one ERA run metric by metric (b minus a).',
    parameters: {
      runId: { type: 'string', required: true, description: 'Run id from era_list_runs.' },
      a: { type: 'string', required: true, description: 'First candidate id, e.g. "C01".' },
      b: { type: 'string', required: true, description: 'Second candidate id, e.g. "C04".' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          run_id: { type: 'string', required: true },
          a: { type: 'string', required: true },
          b: { type: 'string', required: true },
          deltas: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string', required: true },
                a: NullableNumber,
                b: NullableNumber,
                delta: NullableNumber,
              },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `${value.b} minus ${value.a}:\n${value.deltas.map((d) => `  ${d.name}: ${fmt(d.a)} → ${fmt(d.b)} (${signed(d.delta)})`).join('\n')}`,
      }],
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const result = await requireClient(client).compare(args.runId, args.a, args.b)
      return {
        run_id: result.run_id,
        a: result.a.candidate_id,
        b: result.b.candidate_id,
        deltas: Object.keys(result.metric_deltas).map((name) => ({
          name,
          a: result.a.metrics[name] ?? null,
          b: result.b.metrics[name] ?? null,
          delta: result.metric_deltas[name] ?? null,
        })),
      }
    },
  }))

  register(defineTool({
    name: 'era_get_upstream_run',
    host: 'independent',
    description:
      'Get one run of an original ERA entry (a run whose source is "upstream"): what was submitted, how the entry was '
      + 'started, how it ended (failure and error), every number the entry exported with the file each was read from, '
      + 'and the files it wrote. The entry reports no rounds, candidates or guard lines: it decides those itself, so none are made up here.',
    parameters: {
      runId: { type: 'string', required: true, description: 'Run id from era_list_runs whose source is "upstream".' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          run_id: { type: 'string', required: true },
          entry_id: { type: 'string', required: true },
          entry_title: { type: 'string', required: true },
          state: { type: 'string', required: true },
          failure: { type: 'string', required: true, description: 'How a run that did not complete ended: stopped | cancelled | experiment | no-result | launch | source-check | interrupted; empty otherwise.' },
          error: NullableString,
          exit_code: NullableInteger,
          source_version: { type: 'string', required: true },
          source_commit: { type: 'string', required: true },
          command: { type: 'array', required: true, items: { type: 'string' } },
          inputs: { type: 'array', required: true, items: SUBMITTED_ROW },
          metrics: { type: 'array', required: true, items: EXPORTED_METRIC_ROW },
          artifacts: { type: 'array', required: true, items: EXPORTED_FILE_ROW },
          log_tail: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `Run ${value.run_id} [${value.state}] original entry ${value.entry_id} ("${value.entry_title}") version ${value.source_version}`,
          `command: ${value.command.join(' ')}`,
          `inputs: ${value.inputs.length === 0 ? 'none (the entry used its own defaults)' : value.inputs.map((input) => `${input.id} ${input.state}${input.value === null ? '' : `=${JSON.stringify(input.value)}`}`).join('; ')}`,
          `metrics: ${value.metrics.length === 0 ? 'none exported' : value.metrics.map((m) => `${m.label || m.id} (${m.direction}) = ${fmt(m.value)}${m.value === null ? ` [${m.sources.map((s) => fmt(s.value)).join(', ')}]` : ''} from ${[...new Set(m.sources.map((s) => s.file))].join(', ')}${m.problem ? ` — ${m.problem}` : ''}`).join('; ')}`,
          `files: ${value.artifacts.length === 0 ? 'none' : value.artifacts.map((file) => `${file.path} (${file.size_bytes} B)`).join(', ')}`,
          value.failure ? `ended as ${value.failure}: ${value.error ?? '-'} (exit code ${value.exit_code ?? '-'})` : `exit code ${value.exit_code ?? '-'}`,
          value.log_tail ? `log (end):\n${value.log_tail}` : '',
        ].filter(Boolean).join('\n'),
      }],
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const detail: UpstreamRunDetail = await requireClient(client).upstreamRun(args.runId)
      return {
        run_id: detail.run_id,
        entry_id: detail.entry_id,
        entry_title: detail.entry_title,
        state: detail.state,
        failure: detail.failure,
        error: detail.error,
        exit_code: detail.exit_code,
        source_version: detail.source.version,
        source_commit: detail.source.commit ?? '',
        command: detail.command,
        inputs: detail.inputs.map((record) => ({
          id: record.id,
          state: record.state,
          value: record.value === null || record.value === undefined ? null : String(record.value),
          delivered: record.delivered,
          sha256: record.sha256,
        })),
        metrics: detail.metrics.map((metric) => ({
          id: metric.id,
          label: metric.label,
          direction: metric.direction,
          value: metric.value,
          sources: metric.values.map((sample) => ({ value: sample.value, file: sample.file, pointer: sample.pointer, sha256: sample.sha256 })),
          problem: metric.problem,
        })),
        artifacts: detail.artifacts.map((file) => ({ path: file.path, size_bytes: file.size_bytes })),
        log_tail: detail.log_tail,
      }
    },
  }))

  return () => {
    for (const dispose of disposers.splice(0)) dispose()
  }
}
