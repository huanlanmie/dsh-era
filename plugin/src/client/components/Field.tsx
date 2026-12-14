import { createContext, useContext, useId, type ReactElement, type ReactNode } from 'react'
import styles from '../EraPanel.module.css'

interface FieldContext {
  id: string
  invalid: boolean
  describedBy: string | undefined
}

const FieldCtx = createContext<FieldContext | null>(null)

/**
 * Props a control spreads to be named and described by the field around it, so that a screen
 * reader announces the label, the hint and the problem of the field with the control.
 */
export function fieldProps(): { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined } {
  const field = useContext(FieldCtx)
  return {
    id: field?.id ?? '',
    'aria-describedby': field?.describedBy,
    'aria-invalid': field?.invalid === true ? true : undefined,
  }
}

/**
 * A labelled form control. The label wraps its control, so clicking the text focuses it. A
 * `hint` says what to put in; an `error` (shown under the control) says what is wrong with it.
 */
export function Field({
  label,
  hint,
  error,
  wide,
  grow,
  id,
  children,
}: {
  label: string
  hint?: string
  /** Why the control is not acceptable as it is; shown under it. */
  error?: string | null
  /** Spans every column of the form grid. */
  wide?: boolean
  /** Takes the remaining width of a row. */
  grow?: boolean
  /** A fixed id, for focusing the field from elsewhere. */
  id?: string
  children: ReactNode
}): ReactElement {
  const generated = useId()
  const fieldId = id ?? generated
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <FieldCtx.Provider value={{ id: fieldId, invalid: error !== undefined && error !== null && error !== '', describedBy }}>
      <label className={`${styles.field} ${wide ? styles.fieldWide : ''} ${grow ? styles.fieldGrow : ''}`}>
        <span className={styles.fieldLabel}>{label}</span>
        {children}
        {hint ? <span className={styles.hint} id={hintId}>{hint}</span> : null}
        {error ? (
          <span className={styles.fieldError} id={errorId}>
            {error}
          </span>
        ) : null}
      </label>
    </FieldCtx.Provider>
  )
}
