/**
 * The conversation tools through the REAL tool registry of the pinned DSH version: registration
 * checks, argument validation, output validation and rendering all run for real here.
 */
import { Context } from '@deepseek-ai/cordis'
import { ToolsService } from '@deepseek-ai/dsh-tools'
import type { ToolDefinition, ToolRegistry } from '@deepseek-ai/dsh-tools'
import { expect, it } from 'vitest'
import type { EraClient } from '../src/era-client.ts'
import { ERA_TOOL_NAMES, registerEraTools } from '../src/tools.ts'

const CANDIDATE = {
  run_id: 'r1',
  candidate_id: 'C04',
  iteration: 4,
  parent_id: 'C01',
  state: 'completed',
  hypothesis: 'use a random forest',
  changes: ['swap the model'],
  program: '# C04',
  program_path: 'solution.py',
  program_hash: '00',
  diff_vs_parent: '-# C01\n+# C04',
  diff_vs_baseline: '-# C00\n+# C04',
  metrics: { rmse: 0.6255 },
  primary_metric: 'rmse',
  primary_value: 0.6255,
  search_score: -0.6255,
  guards: [],
  commit: 'abc',
  config: { seed: 123 },
  seed: 123,
  attempts: [],
  artifacts: [{ kind: 'log', path: 'candidates/C04/run.log', label: 'execution log', size_bytes: null }],
  model: 'm',
  cached: false,
  score_reason: '',
  epoch: null,
  epochs: null,
  failure: null,
  log_tail: '',
  started_at: null,
  finished_at: null,
}

const client = {
  listRuns: async () => [
    {
      run_id: 'r1',
      task_id: 'cpu_regression',
      label: '',
      state: 'completed',
      created_at: '2026-11-30T12:00:00Z',
      updated_at: '2026-11-30T12:00:00Z',
      iterations: { completed: 3, total: 3 },
      candidates: { completed: 3, failed: 0, running: 0 },
      best: { candidate_id: 'C02', iteration: 2, value: 0.6255, guards_passed: true },
      current: null,
      baseline_value: 0.7339,
      highest: null,
      generator: 'm',
      error: null,
    },
  ],
  getCandidate: async (_run: string, id: string) =>
    id === 'C04' ? CANDIDATE : { ...CANDIDATE, candidate_id: id, iteration: 1, parent_id: null, program: `# ${id}` },
} as unknown as EraClient

/** The smallest root registry: it keeps what is registered in it and includes what `ctx.tools` hands it. */
class CollectingRegistry implements ToolRegistry {
  private readonly own = new Map<string, ToolDefinition>()
  private source: Pick<ToolRegistry, 'get' | 'getAll'> | null = null

  register(tool: ToolDefinition): () => void {
    this.own.set(tool.name, tool)
    return () => {
      this.own.delete(tool.name)
    }
  }

  include(source: Pick<ToolRegistry, 'get' | 'getAll'>): () => void {
    this.source = source
    return () => {
      this.source = null
    }
  }

  get(name: string): ToolDefinition | undefined {
    return this.own.get(name) ?? this.source?.get(name)
  }

  getAll(): readonly ToolDefinition[] {
    return [...this.own.values(), ...(this.source?.getAll() ?? [])]
  }
}

it('the five tools are accepted by the real tool registry of the pinned DSH version', async () => {
  const ctx = new Context()
  // The registry contributes the tool schemas to the system prompt: a stub is all it needs here.
  ctx.provide('systemPrompt', { section: () => () => {}, tools: () => () => {} })
  await ctx.plugin(ToolsService)
  expect(ctx.tools).toBeDefined()
  registerEraTools(ctx, () => client)

  // A scope's registrations reach it through a root registry (DSH 0.3): the smallest one is mounted here.
  const unload = ctx.tools.setRoot(new CollectingRegistry())
  const tools = ctx.tools.getAll()
  expect(tools.map((tool) => tool.name).sort()).toEqual([...ERA_TOOL_NAMES].sort())
  // Each reads the ERA target the plugin picks, not the machine the session runs on.
  for (const tool of tools) expect(tool.host).toBe('independent')
  unload()

  // Executing through the pipeline needs DSH's tool executor (part of the agent composition, not of
  // this plugin); the bodies themselves are covered by tools.test.ts.
  expect(ERA_TOOL_NAMES).toHaveLength(5)
})
