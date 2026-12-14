/** Number, time and duration formatting for the dashboard (raw units, never the search score). */
import type { GpuInfo } from '../wire.ts'

export function fmtValue(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–'
  // Four significant digits are right for a score; a count in the thousands deserves its units.
  return Number(value.toPrecision(Math.abs(value) >= 1000 ? 7 : digits)).toString()
}

export function fmtDelta(delta: number | null | undefined, digits = 4): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '–'
  const text = fmtValue(Math.abs(delta), digits)
  return delta > 0 ? `+${text}` : delta < 0 ? `−${text}` : text
}

export function fmtPercent(done: number | null | undefined, total: number | null | undefined): string {
  if (!done || !total) return ''
  return `${Math.round((done / total) * 100)}%`
}

/** "3/5" rounds of a search. An original entry reports no rounds: then `none` ("未提供"),
 * never a made-up count. */
export function fmtRounds(run: { iterations?: { completed: number; total: number } | null }, none: string): string {
  return run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : none
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '–'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '–'
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${Math.round(seconds - minutes * 60)}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes - hours * 60}m`
}

/** Seconds between two ISO timestamps. */
export function secondsBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) return null
  const ms = new Date(end).getTime() - new Date(start).getTime()
  return Number.isFinite(ms) ? Math.max(0, ms / 1000) : null
}

/** When something happened, shortly: the time if it was today, else the date. */
export function fmtWhen(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '–'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const today = new Date(now).toDateString() === date.toDateString()
  return today
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'numeric', day: 'numeric' })
}

/** A duration in whole hours, minutes and seconds, for a caller that names the units in the user's language. */
export function durationParts(seconds: number | null | undefined): { h: number; m: number; s: number } | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null
  const whole = Math.max(0, Math.floor(seconds))
  return { h: Math.floor(whole / 3600), m: Math.floor((whole % 3600) / 60), s: whole % 60 }
}

/** A duration in words: the two largest units that are not zero ("8 分 12 秒", "1 小时 5 分"). */
export function fmtDurationIn(seconds: number | null | undefined, units: { h: string; m: string; s: string }): string {
  const parts = durationParts(seconds)
  if (parts === null) return '–'
  if (parts.h > 0) return `${parts.h} ${units.h} ${parts.m} ${units.m}`
  if (parts.m > 0) return `${parts.m} ${units.m} ${parts.s} ${units.s}`
  return `${parts.s} ${units.s}`
}

export function fmtBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export interface GpuSummary {
  /** The distinct GPU names with their count, e.g. `GeForce RTX 2080 Ti ×4`. */
  names: string
  usedGb: number
  totalGb: number
  /** Mean utilization over the GPUs that report one. */
  util: number
}

const round1 = (value: number): number => Math.round(value * 10) / 10

/** One line for a server's GPUs; null when the server reports none. */
/** `separator` joins the names the way the user's language lists things. */
export function gpuSummary(gpus: readonly GpuInfo[], separator = '、'): GpuSummary | null {
  if (gpus.length === 0) return null
  const counts = new Map<string, number>()
  for (const gpu of gpus) {
    const name = gpu.name.replace(/^NVIDIA\s+/i, '')
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const names = [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(separator)
  const usedMb = gpus.reduce((sum, gpu) => sum + (gpu.memory_used_mb ?? 0), 0)
  const totalMb = gpus.reduce((sum, gpu) => sum + gpu.memory_total_mb, 0)
  const reporting = gpus.filter((gpu) => gpu.utilization_pct !== undefined)
  const util = reporting.length === 0 ? 0 : Math.round(reporting.reduce((sum, gpu) => sum + (gpu.utilization_pct ?? 0), 0) / reporting.length)
  return { names, usedGb: round1(usedMb / 1024), totalGb: round1(totalMb / 1024), util }
}

/** "Nice" tick candidates covering [low, high] (about `count` ticks). */
export function niceTicks(low: number, high: number, count = 5): number[] {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return []
  if (high === low) {
    high = low + 1
  }
  const span = high - low
  const step0 = span / Math.max(1, count)
  const magnitude = 10 ** Math.floor(Math.log10(step0))
  const residual = step0 / magnitude
  const step = (residual >= 5 ? 10 : residual >= 2 ? 5 : residual >= 1 ? 2 : 1) * magnitude
  const start = Math.ceil(low / step) * step
  const ticks: number[] = []
  for (let value = start; value <= high + step * 1e-9; value += step) ticks.push(Number(value.toPrecision(12)))
  return ticks
}
