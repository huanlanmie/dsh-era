/**
 * How an original-entry run is read on the dashboard: pure functions over what the service
 * answered (no React, no DOM), so they are tested against the captured contract.
 *
 * An original run has no rounds, no candidates and no lineage of the plugin's: the entry
 * exported what it exported. So nothing here derives a "best" or a progress: every number is
 * shown with the file and the pointer it was read from, under the label the entry gave it.
 */
import type { EntrySummary, MetricValue, RunSummary, UpstreamArtifact, UpstreamRunDetail } from '../wire.ts'

/** The service's own records, present in every run folder. */
export const RECORD_FILES: ReadonlySet<string> = new Set([
  'request.json',
  'plan.json',
  'entry.json',
  'source_check.json',
  'launch.json',
  'supervisor.json',
  'process.json',
  'upstream.log',
  'supervisor.log',
  'upstream.json',
])

/** Whether a run was started from an original entry. A record without `source` is an old plugin run. */
export function isUpstream(run: RunSummary | null | undefined): boolean {
  return run?.source === 'upstream'
}

export interface ArtifactGroup {
  id: 'records' | 'other' | (string & {})
  label: string
  files: UpstreamArtifact[]
}

/**
 * The artifacts of a run in the order worth reading: the service's records, then what the
 * entry declared (each group under its own label), then the rest of the output folder.
 */
export function artifactGroups(
  detail: UpstreamRunDetail,
  entry: Pick<EntrySummary, 'artifacts'> | null,
  labels: { records: string; other: string },
): ArtifactGroup[] {
  const listed = new Map(detail.artifacts.map((artifact) => [artifact.path, artifact]))
  const take = (path: string): UpstreamArtifact[] => {
    const exact = listed.get(path)
    // A service that predates the naming of groups names a file by its place in the output folder.
    const key = exact ? path : [...listed.keys()].find((candidate) => candidate.endsWith(`/${path}`))
    const artifact = key === undefined ? undefined : listed.get(key)
    if (key !== undefined) listed.delete(key)
    return artifact ? [artifact] : [] // not listed any more, or already shown under an earlier group
  }
  const groups: ArtifactGroup[] = []
  const records = detail.artifacts.filter((artifact) => RECORD_FILES.has(artifact.path))
  for (const artifact of records) listed.delete(artifact.path)
  if (records.length > 0) groups.push({ id: 'records', label: labels.records, files: records })
  const declared = new Map((entry?.artifacts ?? []).map((group) => [group.id, group.label]))
  for (const [id, paths] of Object.entries(detail.artifact_groups)) {
    const files = paths.flatMap(take)
    if (files.length > 0) groups.push({ id, label: declared.get(id) ?? id, files })
  }
  if (listed.size > 0) groups.push({ id: 'other', label: labels.other, files: [...listed.values()] })
  return groups
}

export interface MetricLine {
  id: string
  /** The entry's own label: RMSE and a negated RMSE are two metrics and are never merged. */
  title: string
  unit: string
  direction: 'max' | 'min'
  value: number | null
  samples: MetricValue['values']
  problem: string
}

/** Every number the entry exported, each with the file and pointer it came from. */
export function metricLines(metrics: MetricValue[]): MetricLine[] {
  return metrics.map((metric) => ({
    id: metric.id,
    title: metric.label || metric.id,
    unit: metric.unit,
    direction: metric.direction,
    value: metric.value,
    samples: metric.values,
    problem: metric.problem,
  }))
}

/** The name a file is saved under when it is downloaded (the last stretch of its path in the run). */
export function downloadName(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || path
}
