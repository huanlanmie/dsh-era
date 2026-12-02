import type { ReactElement, ReactNode } from 'react'
import styles from '../EraPanel.module.css'

/** A labelled form control (the label wraps the control, so clicking the text focuses it). */
export function Field({
  label,
  hint,
  wide,
  grow,
  children,
}: {
  label: string
  hint?: string
  /** Spans every column of the form grid. */
  wide?: boolean
  /** Takes the remaining width of a row. */
  grow?: boolean
  children: ReactNode
}): ReactElement {
  return (
    <label className={`${styles.field} ${wide ? styles.fieldWide : ''} ${grow ? styles.fieldGrow : ''}`}>
      <span>{label}</span>
      {children}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  )
}
