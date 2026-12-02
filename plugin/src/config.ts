/**
 * Plugin configuration: the `dsh-era` row config, validated by the Loader. It must be a
 * schemastery Schema (a plain object is rejected and fails the load).
 *
 * Secrets never live here: `tokenEnv` and `llmApiKeyEnv` are NAMES of environment variables,
 * matching how DSH profiles reference provider keys (`apiKeyEnv`). DSH loads `~/.dsh/.env` at boot,
 * so a desktop-launched Harness picks the key up from there.
 */
import z from '@deepseek-ai/schemastery'

/** `local`: the plugin spawns and supervises `era serve`. `remote`: it only connects (D9). */
export type TopologyMode = 'local' | 'remote'

/** `openai`: child programs come from a chat model. `scripted`: fixed programs, no model needed. */
export type GeneratorKind = 'openai' | 'scripted'

/** Where a run can execute. `local` is this machine; `ssh` is reached through a tunnel; `url` is already reachable. */
export type TargetKind = 'local' | 'ssh' | 'url'

export interface TargetConfig {
  /** The name the dashboard shows and calls reference. */
  name: string
  kind: TargetKind
  /** Base URL of the ERA service on that target. */
  serviceUrl: string
  /** kind `ssh`: the ssh destination (alias or user@host) the tunnel goes through. */
  sshHost: string
  /** kind `ssh`: loopback port on this machine forwarding to the target's service. */
  localPort: number
  /** kind `ssh`: the service's port on the target (default 18765). */
  remotePort: number
  /** Extra ssh arguments, e.g. an identity file (as separate entries). */
  sshArgs: string[]
  /** kind `local`: the executable that starts `era serve`. */
  pythonBin: string
  /** kind `local`: folder of the task definitions (empty: the repository's tasks). */
  tasksDir: string
  /** kind `local`: folder the service writes runs to (empty: <DSH home>/era/runs). */
  runsDir: string
  /** kind `local`: folder receiving the service log (empty: <DSH home>/era/logs). */
  logDir: string
}

export interface EraConfig {
  /** Kept for backward compatibility: with no `targets`, these fields configure the only target. */
  mode: TopologyMode
  serviceUrl: string
  pollMs: number
  tokenEnv: string
  toolsEnabled: boolean
  pythonBin: string
  tasksDir: string
  runsDir: string
  logDir: string
  generator: GeneratorKind
  llmModel: string
  llmBaseUrl: string
  llmApiKeyEnv: string
  scriptedPrograms: string
  /** Execution targets; the first one is the default. Empty = one local target from the fields above. */
  targets: TargetConfig[]
}

export const CONFIG_NS = 'dsh-era'

export const TargetSchema: z<TargetConfig> = z.object({
  name: z.string().required(),
  kind: z.union(['local', 'ssh', 'url']).default('url'),
  serviceUrl: z.string().default('http://127.0.0.1:18765'),
  sshHost: z.string().default(''),
  localPort: z.number().step(1).min(1024).max(65_535).default(18766),
  remotePort: z.number().step(1).min(1).max(65_535).default(18765),
  sshArgs: z.array(z.string()).default([]),
  pythonBin: z.string().default(''),
  tasksDir: z.string().default(''),
  runsDir: z.string().default(''),
  logDir: z.string().default(''),
})

export const Config: z<EraConfig> = z.object({
  mode: z.union(['local', 'remote']).default('remote'),
  serviceUrl: z.string().default('http://127.0.0.1:18765'),
  pollMs: z.number().step(1).min(500).max(60_000).default(2500),
  tokenEnv: z.string().default('ERA_SERVICE_TOKEN'),
  toolsEnabled: z.boolean().default(true),
  pythonBin: z.string().default('era'),
  tasksDir: z.string().default(''),
  runsDir: z.string().default(''),
  logDir: z.string().default(''),
  generator: z.union(['openai', 'scripted']).default('openai'),
  llmModel: z.string().default(''),
  llmBaseUrl: z.string().default(''),
  llmApiKeyEnv: z.string().default('ERA_LLM_API_KEY'),
  scriptedPrograms: z.string().default(''),
  targets: z.array(TargetSchema).default([]),
})
