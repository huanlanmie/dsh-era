import { type KeyboardEvent } from 'react';
/** The current snapshot of a store (the panel's memory, the runs), re-rendered whenever it changes. */
export declare function useStore<T>(store: {
    subscribe: (listener: () => void) => () => void;
    get: () => T;
}): T;
/**
 * Keys of a `role="tablist"`: the arrow keys and Home / End move between the tabs, and Enter or
 * Space activates the tab that has the focus. A tab that has to load something is thus never
 * opened by merely moving past it.
 */
export declare function tabListKeys(event: KeyboardEvent<HTMLElement>, activate: (index: number) => void): void;
/**
 * Keys of a menu of further actions (a `<details>` with button items): Escape closes it and
 * puts the focus back on what opened it.
 */
export declare function menuKeys(event: KeyboardEvent<HTMLDetailsElement>): void;
/**
 * Where the left edge of a menu of further actions goes, in pixels from the left edge of its ⋯:
 * under the ⋯'s right edge, as far as that keeps the menu inside the panel, and never closer to
 * either edge of the panel than `margin`. A menu hung from the ⋯ alone would hang past the panel
 * wherever the ⋯ does not sit at the far right of its row (a row of few buttons, a narrow panel).
 */
export declare function menuOffset(button: {
    left: number;
    right: number;
}, panel: {
    left: number;
    right: number;
}, menuWidth: number, margin?: number): number;
/** Places a menu of further actions (`<details>` with its items marked `data-menu-items`) once it is open: see `menuOffset`. */
export declare function placeMenu(details: HTMLDetailsElement): void;
/**
 * What scrolls when the page is scrolled past `of`: the nearest ancestor that scrolls (the host's
 * panel, the window), to be put back where it was.
 */
export declare function scrollingParent(of: HTMLElement | null): HTMLElement | null;
/** Calls `poll` at once and then every `everyMs`, while `active`. */
export declare function usePolling(poll: () => Promise<void>, everyMs: number, active: boolean): void;
/** Writes `text` to the clipboard; false when the browser would not let it. */
export declare function copyText(text: string): Promise<boolean>;
