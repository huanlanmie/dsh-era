import type { ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import { Field } from './Field.tsx'
import { usePathPicker, type PathTarget } from './PathPicker.tsx'
import styles from '../EraPanel.module.css'

/** A path field with a "browse" button: the dialog fills the box, typing still works. */
export function PathField({
  t,
  label,
  hint,
  value,
  onChange,
  mode = 'dir',
  target,
  placeholder,
  wide,
}: {
  /** Spans every column of the form grid. */
  wide?: boolean
  t: Translate
  label: string
  hint?: string
  value: string
  onChange: (path: string) => void
  mode?: 'dir' | 'file'
  /** Where to look; omitted means this machine. */
  target?: PathTarget
  placeholder?: string
}): ReactElement {
  const pick = usePathPicker()
  return (
    <Field label={label} hint={hint} wide={wide}>
      <span className={styles.pathField}>
        <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
        <button
          type="button"
          className={styles.button}
          onClick={() => void pick({ title: label, mode, target, start: value === '' ? undefined : value }).then((chosen) => chosen !== null && onChange(chosen))}
        >
          {t('browse')}
        </button>
      </span>
    </Field>
  )
}
