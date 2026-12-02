import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import type { EraClient } from '../src/era-client.ts'
import { ERA_TOOL_NAMES, registerEraTools } from '../src/tools.ts'
import { emptyView, foldEvents, kpisOf } from '../src/viewmodel.ts'
import type { EraEvent } from '../src/wire.ts'

const TIME = '2026-11-30T12:00:00Z'

function event(seq: number, type: EraEvent['type'], data: unknown, runId = 'r1'): EraEvent {
  return { schema_version: 1, seq, time: TIME, run_id: runId, type, data } as EraEvent
}

const generated = (seq: number, id: string, iteration: number, parent: string, state: 'completed' | 'failed', value?: number, guardsPassed?: boolean): EraEvent[] => {
  const out: EraEvent[] = [
    event(seq, 'candidate.generated', {
      candidate_id: id,
      iteration,
      parent_id: parent,
      hypothesis: `hypothesis of ${id}`,
      changes: ['a change'],
      program_hash: '00',
      model: 'm',
      usage: {},
      attempt: 1,
      raw_response_path: null,
    }),
  ]
  if (state === 'completed') {
    out.push(
      event(seq + 1, 'candidate.evaluated', {
        candidate_id: id,
        iteration,
        metrics: { dice: value },
        primary_metric: 'dice',
        primary_value: value,
        search_score: guardsPassed === false ? -1 : value,
        guards: guardsPassed === false ? [{ metric: 'fp', op: '<=', value: 2, actual: 5, passed: false, reason: 'violated' }] : [],
        cached: false,
        duration_sec: null,
        artifacts: [],
      }),
    )
    // Every finished round closes with iteration.completed (the engine emits it right after the score).
    out.push(event(seq + 2, 'iteration.completed', { iteration, candidate_id: id, best_id: id, best_value: value }))
  }
  return out
}

describe('the event fold', () => {
  it('keeps the baseline out of the candidate rows', () => {
    const view = foldEvents(
      emptyView(),
      [
        event(1, 'run.created', { task_id: 't', num_iterations: 3, c_puct: 1, era_commit: 'c', generator: 'g', config_hash: 'h' }),
        event(2, 'attempt.started', { candidate_id: 'C00', attempt_id: 'C00-a1', stage: 'execute' }),
        event(3, 'attempt.progress', { candidate_id: 'C00', attempt_id: 'C00-a1', epoch: 1, epochs: 2, completed: null, total: null, metrics: {}, message: '' }),
      ],
    )
    expect(view.rows).toHaveLength(0)
    expect(view.baseline).toMatchObject({ candidateId: 'C00', state: 'executing', epoch: 1 })
  })

  it('gives a candidate that failed before it existed its round and parent', () => {
    const view = foldEvents(emptyView(), [
      event(1, 'candidate.failed', { candidate_id: 'C04', iteration: 4, attempt_id: null, stage: 'generate', reason: 'no program', log_path: null, parent_id: 'C02' }),
    ])
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0]).toMatchObject({ candidateId: 'C04', iteration: 4, parentId: 'C02', state: 'failed', failure: { stage: 'generate' } })
  })

  it('ends whatever was in flight as stopped and keeps finished candidates', () => {
    const view = foldEvents(
      emptyView(),
      [
        ...generated(1, 'C01', 1, 'C00', 'completed', 0.5),
        ...generated(4, 'C02', 2, 'C01', 'completed', 0.6),
        event(7, 'candidate.generated', {
          candidate_id: 'C03',
          iteration: 3,
          parent_id: 'C02',
          hypothesis: 'h',
          changes: [],
          program_hash: '00',
          model: 'm',
          usage: {},
          attempt: 1,
          raw_response_path: null,
        }),
        event(8, 'attempt.started', { candidate_id: 'C03', attempt_id: 'C03-a1', stage: 'execute' }),
        event(9, 'run.stopped', { reason: 'stopped by user', by: 'user' }),
      ],
    )
    expect(view.state).toBe('stopped')
    expect(view.rows.map((row) => [row.candidateId, row.state])).toEqual([
      ['C01', 'completed'],
      ['C02', 'completed'],
      ['C03', 'stopped'],
    ])
    expect(view.iterationsDone).toBe(2)
  })

  it('skips events that were already folded', () => {
    const events = generated(1, 'C01', 1, 'C00', 'completed', 0.5)
    const once = foldEvents(emptyView(), events)
    expect(foldEvents(once, events)).toEqual(once)
    expect(once.lastSeq).toBe(3)
  })

  it('finds the best candidate that passes the guard lines for either direction', () => {
    // dice: higher is better. C02 has the best raw value but violates a guard line.
    const dice = foldEvents(
      emptyView(),
      [...generated(1, 'C01', 1, 'C00', 'completed', 0.56, true), ...generated(3, 'C02', 2, 'C01', 'completed', 0.58, false)],
    )
    expect(kpisOf(dice, 'max').bestWithinGuards?.candidateId).toBe('C01')
    expect(kpisOf(dice, 'max').finishedCandidates).toBe(2)
  })
})

describe('the conversation tools', () => {
  it('registers the four read-only tools with a canonical output', () => {
    const registered: ToolDefinition[] = []
    const ctx = { tools: { register(tool: ToolDefinition) { registered.push(tool); return () => {} } } } as unknown as Context
    const dispose = registerEraTools(ctx, () => undefined)
    expect(registered.map((tool) => tool.name)).toEqual([...ERA_TOOL_NAMES])
    for (const tool of registered) {
      expect(tool.output.schema.type).toBe(tool.name === 'era_list_runs' ? 'array' : 'object')
      expect(typeof tool.execute).toBe('function')
    }
    dispose()
  })

  it('era_get_candidate answers by round and projects a diff card from persisted meta', async () => {
    const registered: ToolDefinition[] = []
    const ctx = { tools: { register(tool: ToolDefinition) { registered.push(tool); return () => {} } } } as unknown as Context
    const detail = (id: string, parentId: string | null, program: string) => ({
      run_id: 'r1',
      candidate_id: id,
      iteration: id === 'C00' ? 0 : Number(id.slice(1)),
      parent_id: parentId,
      state: 'completed',
      hypothesis: 'use a random forest',
      changes: ['swap the model'],
      program,
      program_path: 'solution.py',
      program_hash: '00',
      diff_vs_parent: '+model',
      diff_vs_baseline: '+model',
      metrics: { rmse: 0.62 },
      primary_metric: 'rmse',
      primary_value: 0.62,
      search_score: -0.62,
      guards: [],
      commit: 'abc',
      config: {},
      seed: 123,
      attempts: [],
      artifacts: [{ kind: 'log', path: 'candidates/C04/run.log', label: 'execution log', size_bytes: null }],
      model: 'm',
      cached: false,
      score_reason: '',
      epoch: 5,
      epochs: 50,
      failure: null,
      log_tail: '',
      started_at: null,
      finished_at: null,
    })
    // C04 was generated from C01; C01 itself from the baseline.
    const client = { getCandidate: async (_run: string, id: string) => detail(id, id === 'C00' ? null : 'C01', `# ${id}`) } as unknown as EraClient
    registerEraTools(ctx, () => client)
    const tool = registered.find((candidate) => candidate.name === 'era_get_candidate')!
    const exec = { signal: new AbortController().signal } as unknown as ToolRunContext

    const value = (await tool.execute({ runId: 'r1', iteration: 4 }, exec)) as { candidate_id: string; iteration: number; metrics: unknown[] }
    expect(value.candidate_id).toBe('C04')
    expect(value.iteration).toBe(4)
    expect(value.metrics).toEqual([{ name: 'rmse', value: 0.62 }])

    const meta = tool.output.presentationMeta!({ runId: 'r1', iteration: 4 } as never, value as never)
    expect(meta).toEqual({ title: 'C04 vs C01', diffs: [{ path: 'solution.py', oldText: '# C01', newText: '# C04' }] })
    expect(tool.presentResult!({ runId: 'r1', iteration: 4 } as never, { content: [], isError: false, meta } as never)).toMatchObject({ card: 'diff', title: 'C04 vs C01' })
    expect(tool.presentResult!({ runId: 'r1', iteration: 4 } as never, { content: [], isError: true } as never)).toBeUndefined()
  })

  it('fails cleanly when the service is not available', async () => {
    const registered: ToolDefinition[] = []
    const ctx = { tools: { register(tool: ToolDefinition) { registered.push(tool); return () => {} } } } as unknown as Context
    registerEraTools(ctx, () => undefined)
    const tool = registered.find((candidate) => candidate.name === 'era_list_runs')!
    await expect(tool.execute({}, { signal: new AbortController().signal } as unknown as ToolRunContext)).rejects.toThrow(/not available/)
  })
})
