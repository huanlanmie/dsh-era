import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react'
import styles from '../EraPanel.module.css'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * A modal dialog: focus moves into it and stays there, Escape and the backdrop close it, and
 * when it closes focus goes back to whatever opened it.
 */
export function Dialog({
  title,
  onClose,
  children,
  footer,
  testId,
}: {
  title: string
  onClose: () => void
  children?: ReactNode
  /** The buttons; the first one gets the focus (make it the one that changes nothing). */
  footer: ReactNode
  testId?: string
}): ReactElement {
  const titleId = useId()
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = globalThis.document?.activeElement instanceof HTMLElement ? globalThis.document.activeElement : null
    const first = body.current?.querySelector<HTMLElement>(FOCUSABLE)
    ;(body.current?.querySelector<HTMLElement>('[data-autofocus]') ?? first)?.focus()
    return () => {
      // Back to where the user was, unless that is gone.
      if (opener !== null && opener.isConnected) opener.focus()
    }
  }, [])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab' || body.current === null) return
    const focusable = [...body.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null)
    if (focusable.length === 0) return
    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!
    if (event.shiftKey && globalThis.document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && globalThis.document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className={styles.modalOverlay}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={body} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown} data-testid={testId}>
        <div className={styles.dialogHeader}>
          <h3 id={titleId}>{title}</h3>
        </div>
        {children !== undefined && <div className={styles.dialogBody}>{children}</div>}
        <div className={styles.dialogFooter}>{footer}</div>
      </div>
    </div>
  )
}

/**
 * Asks before something that cannot be taken back. It says what will happen, to what and where;
 * the button that changes nothing is focused first, so Escape and Enter both leave things as
 * they are.
 */
export function ConfirmDialog({
  title,
  what,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  testId,
}: {
  title: string
  /** The project, the machine and what the action does to them. */
  what: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  testId?: string
}): ReactElement {
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      testId={testId}
      footer={
        <>
          <button type="button" className={styles.button} data-autofocus onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={`${styles.button} ${styles.buttonDangerSolid}`} onClick={onConfirm} data-testid={testId === undefined ? undefined : `${testId}-confirm`}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className={styles.confirmWhat}>{what}</p>
    </Dialog>
  )
}
