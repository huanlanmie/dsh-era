import { useEffect, useSyncExternalStore, type KeyboardEvent } from 'react'

/** The current snapshot of a store (the panel's memory, the runs), re-rendered whenever it changes. */
export function useStore<T>(store: { subscribe: (listener: () => void) => () => void; get: () => T }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

/**
 * Keys of a `role="tablist"`: the arrow keys and Home / End move between the tabs, and Enter or
 * Space activates the tab that has the focus. A tab that has to load something is thus never
 * opened by merely moving past it.
 */
export function tabListKeys(event: KeyboardEvent<HTMLElement>, activate: (index: number) => void): void {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const current = tabs.findIndex((tab) => tab === event.target)
  if (current < 0 || tabs.length === 0) return
  const step =
    event.key === 'ArrowRight' ? 1
    : event.key === 'ArrowLeft' ? -1
    : event.key === 'Home' ? -current
    : event.key === 'End' ? tabs.length - 1 - current
    : 0
  if (step !== 0) {
    event.preventDefault()
    tabs[(current + step) % tabs.length]?.focus()
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    activate(current)
  }
}

/**
 * Keys of a menu of further actions (a `<details>` with button items): Escape closes it and
 * puts the focus back on what opened it.
 */
export function menuKeys(event: KeyboardEvent<HTMLDetailsElement>): void {
  if (event.key !== 'Escape') return
  event.stopPropagation()
  event.currentTarget.open = false
  event.currentTarget.querySelector<HTMLElement>('summary')?.focus()
}

/**
 * Where the left edge of a menu of further actions goes, in pixels from the left edge of its ⋯:
 * under the ⋯'s right edge, as far as that keeps the menu inside the panel, and never closer to
 * either edge of the panel than `margin`. A menu hung from the ⋯ alone would hang past the panel
 * wherever the ⋯ does not sit at the far right of its row (a row of few buttons, a narrow panel).
 */
export function menuOffset(
  button: { left: number; right: number },
  panel: { left: number; right: number },
  menuWidth: number,
  margin = 12,
): number {
  const least = panel.left + margin
  const most = Math.max(least, panel.right - margin - menuWidth)
  return Math.min(Math.max(button.right - menuWidth, least), most) - button.left
}

/** Places a menu of further actions (`<details>` with its items marked `data-menu-items`) once it is open: see `menuOffset`. */
export function placeMenu(details: HTMLDetailsElement): void {
  const items = details.querySelector<HTMLElement>('[data-menu-items]')
  const panel = details.closest<HTMLElement>('[data-testid="era-panel"]')
  if (!details.open || items === null || panel === null) return
  items.style.left = `${menuOffset(details.getBoundingClientRect(), panel.getBoundingClientRect(), items.offsetWidth)}px`
  items.style.right = 'auto'
}

/**
 * What scrolls when the page is scrolled past `of`: the nearest ancestor that scrolls (the host's
 * panel, the window), to be put back where it was.
 */
export function scrollingParent(of: HTMLElement | null): HTMLElement | null {
  for (let node = of?.parentElement ?? null; node !== null; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node
  }
  return globalThis.document?.scrollingElement instanceof HTMLElement ? globalThis.document.scrollingElement : null
}

/** Calls `poll` at once and then every `everyMs`, while `active`. */
export function usePolling(poll: () => Promise<void>, everyMs: number, active: boolean): void {
  useEffect(() => {
    if (!active) return
    void poll()
    const timer = setInterval(() => void poll(), everyMs)
    return () => clearInterval(timer)
  }, [poll, everyMs, active])
}

/** Writes `text` to the clipboard; false when the browser would not let it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await globalThis.navigator?.clipboard?.writeText(text)
    return true
  } catch {
    return false
  }
}
