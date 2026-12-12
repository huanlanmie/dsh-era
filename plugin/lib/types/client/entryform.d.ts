/**
 * The start form of an original entry: which inputs the user fills, and how what the form
 * holds becomes the request the entry takes. Pure functions (no React, no DOM), so they are
 * tested without rendering the page.
 *
 * What leaves for the service is the entry's declared inputs and nothing else. No model
 * environment, no iteration budget, no single-file convention and no guard line of the
 * plugin's own can be attached here: the request has no field for them.
 */
import type { EntryInputView, EntrySummary, RunSummary, StartEntryRequest } from '../wire.ts';
/**
 * What the form holds, by input id. `undefined` is an input the user never touched: it is left
 * out and the entry uses its own default. `''` is text the user cleared on purpose.
 */
export type EntryFormValues = Record<string, string | boolean | undefined>;
/** The inputs the user fills. A value the service fills in itself is not among them. */
export declare function formInputs(entry: EntrySummary): EntryInputView[];
/** Why the form cannot be sent. `min` and `max` come with the codes that name them. */
export interface EntryFormProblem {
    id: string;
    code: 'required' | 'integer' | 'number' | 'min' | 'max';
    min?: number;
    max?: number;
}
/** What keeps the form from being sent, in the order the entry lists its inputs. */
export declare function formProblems(entry: EntrySummary, values: EntryFormValues): EntryFormProblem[];
/**
 * The request the entry takes. Each touched input goes as its own type has it: a number as a
 * number, a switch as `true` (off is left out), text exactly as typed, and the empty text as
 * the empty text. A cleared number is left out, as if never touched.
 */
export declare function entryStartBody(entry: EntrySummary, values: EntryFormValues, extra?: {
    label?: string;
    requestId?: string;
}): StartEntryRequest;
/** A request id for one click of "start": the service makes a repeated send the same run. */
export declare function newRequestId(now?: number, random?: () => string): string;
/**
 * Whether the answer was lost on the way rather than refused: the exchange timed out or the
 * connection dropped. A start may legitimately take longer than one request: the service
 * verifies the source tree before it lets a run begin.
 */
export declare function answerWasLost(error: unknown): boolean;
/** Long enough for a cold verification of a real source tree: 20 requests of about 18 s. */
export declare const START_ATTEMPTS = 20;
/**
 * Sends a start and, when the answer is lost, asks again with the same request id. The service
 * answers the second ask with the run the first one started, so a slow start is never two runs.
 */
export declare function startEntrySurely(send: (body: StartEntryRequest) => Promise<RunSummary>, body: StartEntryRequest, options?: {
    attempts?: number;
    pauseMs?: number;
}): Promise<RunSummary>;
