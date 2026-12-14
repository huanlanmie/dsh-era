/**
 * Model-facing tools (D7). v1 tools are read-only: starting or stopping a run happens on the
 * dashboard only, because a run can occupy a GPU for many hours.
 *
 * Conventions (DSH plugin-development guide §3): parameters are validated before `execute`;
 * `execute` returns one canonical JSON value while `render` is a separate text projection;
 * `exec.signal` is honored; presenters are pure functions (they run again on log replay).
 */
import type { Context } from '@deepseek-ai/cordis';
import type { EraClient } from './era-client.ts';
/** The model-facing tools this plugin registers (all read-only, D7). */
export declare const ERA_TOOL_NAMES: readonly ["era_list_runs", "era_get_run", "era_get_candidate", "era_compare_candidates", "era_get_upstream_run"];
/**
 * Registers the ERA tools on the tool registry of `ctx` (a context where `tools` is available) and
 * returns the disposer that unregisters them.
 *
 * Every tool is `host: 'independent'`: it reads the ERA target the plugin picks (the dashboard's
 * default, or the one chosen there), not the machine the session runs on, so it answers under any
 * execution-host selection.
 */
export declare function registerEraTools(ctx: Context, client: () => EraClient | undefined): () => void;
