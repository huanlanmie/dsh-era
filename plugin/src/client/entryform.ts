/**
 * The start form of an original entry: which inputs the user fills, and how what the form
 * holds becomes the request the entry takes. Pure functions (no React, no DOM), so they are
 * tested without rendering the page.
 *
 * What leaves for the service is the entry's declared inputs and nothing else. No model
 * environment, no iteration budget, no single-file convention and no guard line of the
 * plugin's own can be attached here: the request has no field for them.
 */
import type { EntryInputView, EntrySummary, InputValue, RunSummary, StartEntryRequest } from '../wire.ts'
import { EraApiError } from './api.ts'

/**
 * What the form holds, by input id. `undefined` is an input the user never touched: it is left
 * out and the entry uses its own default. `''` is text the user cleared on purpose.
 */
export type EntryFormValues = Record<string, string | boolean | undefined>

/** The inputs the user fills. A value the service fills in itself is not among them. */
export function formInputs(entry: EntrySummary): EntryInputView[] {
  return entry.inputs.filter((input) => input.origin !== 'service')
}

/** Why the form cannot be sent. `min` and `max` come with the codes that name them. */
export interface EntryFormProblem {
  id: string
  code: 'required' | 'integer' | 'number' | 'min' | 'max'
  min?: number
  max?: number
}

/** What keeps the form from being sent, in the order the entry lists its inputs. */
export function formProblems(entry: EntrySummary, values: EntryFormValues): EntryFormProblem[] {
  const problems: EntryFormProblem[] = []
  for (const input of formInputs(entry)) {
    const raw = values[input.id]
    const numeric = input.type === 'int' || input.type === 'number'
    const text = input.type === 'text' || input.type === 'file'
    if (raw === undefined || raw === '' || (numeric && String(raw).trim() === '')) {
      // The empty text is sent, so the entry is told; anything else empty is left out.
      if (input.required && !(text && raw === '')) problems.push({ id: input.id, code: 'required' })
      continue
    }
    if (!numeric) continue
    const value = Number(String(raw).trim())
    if (!Number.isFinite(value)) {
      problems.push({ id: input.id, code: input.type === 'int' ? 'integer' : 'number' })
      continue
    }
    if (input.type === 'int' && !Number.isInteger(value)) problems.push({ id: input.id, code: 'integer' })
    if (input.min !== null && value < input.min) problems.push({ id: input.id, code: 'min', min: input.min })
    if (input.max !== null && value > input.max) problems.push({ id: input.id, code: 'max', max: input.max })
  }
  return problems
}

/**
 * The request the entry takes. Each touched input goes as its own type has it: a number as a
 * number, a switch as `true` (off is left out), text exactly as typed, and the empty text as
 * the empty text. A cleared number is left out, as if never touched.
 */
export function entryStartBody(
  entry: EntrySummary,
  values: EntryFormValues,
  extra: { label?: string; requestId?: string } = {},
): StartEntryRequest {
  const inputs: Record<string, InputValue> = {}
  for (const input of formInputs(entry)) {
    const raw = values[input.id]
    if (input.type === 'flag') {
      if (raw === true) inputs[input.id] = true
      continue
    }
    if (raw === undefined) continue
    if (raw === '') {
      // An empty text is a value the entry is told about; an empty number is not a number.
      if (input.type === 'text' || input.type === 'file') inputs[input.id] = ''
      continue
    }
    if ((input.type === 'int' || input.type === 'number') && String(raw).trim() === '') continue
    if (input.type === 'int' || input.type === 'number') inputs[input.id] = Number(String(raw).trim())
    else inputs[input.id] = String(raw)
  }
  const body: StartEntryRequest = { inputs }
  if (extra.label) body.label = extra.label
  if (extra.requestId) body.request_id = extra.requestId
  return body
}

/** A request id for one click of "start": the service makes a repeated send the same run. */
export function newRequestId(now: number = Date.now(), random: () => string = randomHex): string {
  return `run-${now.toString(36)}-${random()}`
}

function randomHex(): string {
  const source = globalThis.crypto
  if (source && typeof source.getRandomValues === 'function') {
    const bytes = new Uint8Array(8)
    source.getRandomValues(bytes)
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  return `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Whether the answer was lost on the way rather than refused: the exchange timed out or the
 * connection dropped. A start may legitimately take longer than one request: the service
 * verifies the source tree before it lets a run begin.
 */
export function answerWasLost(error: unknown): boolean {
  if (error instanceof EraApiError) return /timeout|abort/i.test(error.message)
  if (error instanceof Error) return error.name === 'TimeoutError' || error.name === 'AbortError' || error instanceof TypeError
  return false
}

/** Long enough for a cold verification of a real source tree: 20 requests of about 18 s. */
export const START_ATTEMPTS = 20

/**
 * Sends a start and, when the answer is lost, asks again with the same request id. The service
 * answers the second ask with the run the first one started, so a slow start is never two runs.
 */
export async function startEntrySurely(
  send: (body: StartEntryRequest) => Promise<RunSummary>,
  body: StartEntryRequest,
  options: { attempts?: number; pauseMs?: number } = {},
): Promise<RunSummary> {
  const attempts = options.attempts ?? START_ATTEMPTS
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await send(body)
    } catch (error) {
      if (!answerWasLost(error) || attempt >= attempts) throw error
      await new Promise((resolve) => setTimeout(resolve, options.pauseMs ?? 3_000))
    }
  }
}
