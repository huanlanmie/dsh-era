import type { EntrySummary } from '../wire.ts'

/** The entry the first-run guide runs: the official unit tests of the search core. No model, no data. */
export const SELF_TEST = 'official-futs-test'

/** Run IDs are local to one service. Keep the pair in both the menu and saved selection. */
export function runKey(target: string, runId: string): string {
  return JSON.stringify([target, runId])
}

/** The two parts of a run key, or null for anything else. */
export function splitKey(key: string | null | undefined): { target: string; runId: string } | null {
  return key ? resolveRun(key, []) : null
}

export function resolveRun(key: string, runs: { target: string; run_id: string }[]): { target: string; runId: string } | null {
  if (!key) return null
  if (key.startsWith('[')) {
    try {
      const pair: unknown = JSON.parse(key)
      if (Array.isArray(pair) && pair.length === 2 && pair.every((item) => typeof item === 'string' && item)) {
        return { target: pair[0]!, runId: pair[1]! }
      }
    } catch {
      return null
    }
    return null
  }
  // Prior versions persisted only an ID. Restore those only when the owner is unambiguous.
  const matches = runs.filter((run) => run.run_id === key)
  return matches.length === 1 ? { target: matches[0]!.target, runId: key } : null
}

/** What a new experiment runs: an original project (`entry:<id>`) or a task of the plugin's own (`task:<id>`). */
export type ProjectChoice = { kind: 'entry'; id: string } | { kind: 'task'; id: string }

export const ofEntry = (entry: Pick<EntrySummary, 'entry_id'>): string => `entry:${entry.entry_id}`
export const ofTask = (task: { id: string }): string => `task:${task.id}`

export function parseChoice(choice: string): ProjectChoice | null {
  if (choice.startsWith('entry:')) return { kind: 'entry', id: choice.slice('entry:'.length) }
  if (choice.startsWith('task:')) return { kind: 'task', id: choice.slice('task:'.length) }
  return null
}

export function defaultEntry(entries: EntrySummary[]): string {
  const ready = entries.filter((entry) => entry.launchable && entry.ready)
  const entry = ready.find((item) => item.entry_id !== SELF_TEST) ?? ready[0]
  return entry ? 'entry:' + entry.entry_id : ''
}
