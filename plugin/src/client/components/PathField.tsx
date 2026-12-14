import type { ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import { Field, fieldProps } from './Field.tsx'
import { ownerName, usePathPicker, type PathTarget } from './PathPicker.tsx'
import { splitPath } from '../filecheck.ts'
import styles from '../EraPanel.module.css'

/** The box and the browse button; it lives inside its field, so it can be named by it. */
function PathInput({
  value,
  placeholder,
  onChange,
  onBlur,
  browse,
  buttonLabel,
}: {
  value: string
  placeholder?: string
  onChange: (path: string) => void
  onBlur?: () => void
  browse: () => void
  buttonLabel: string
}): ReactElement {
  const { id, 'aria-describedby': describedBy, 'aria-invalid': invalid } = fieldProps()
  return (
    <span className={styles.pathField}>
      <input id={id} aria-describedby={describedBy} aria-invalid={invalid} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} spellCheck={false} />
      <button type="button" className={styles.button} onClick={browse}>
        {buttonLabel}
      </button>
    </span>
  )
}

/**
 * A path field with a browse button: the dialog fills the box, typing still works. A path means
 * something on one machine, so the field always says which one — and its picker looks there only.
 */
export function PathField({
  t,
  label,
  hint,
  error,
  value,
  onChange,
  onBlur,
  mode = 'dir',
  target,
  placeholder,
  wide,
  id,
  buttonLabel,
}: {
  /** Spans every column of the form grid. */
  wide?: boolean
  t: Translate
  label: string
  hint?: string
  error?: string | null
  value: string
  onChange: (path: string) => void
  onBlur?: () => void
  /** `file`: only a file can be chosen. `dir`: only a folder. */
  mode?: 'dir' | 'file'
  /** The machine the path belongs to; omitted means this machine. */
  target?: PathTarget
  placeholder?: string
  /** A fixed id, for focusing the field from elsewhere. */
  id?: string
  /** What the browse button says; by default it names the machine. */
  buttonLabel?: string
}): ReactElement {
  const pick = usePathPicker()
  const owner = ownerName(target, t)
  const note = t('pathOnMachine', { name: owner })
  return (
    <Field label={label} hint={hint ? `${hint} · ${note}` : note} error={error} wide={wide} id={id}>
      <PathInput
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onBlur={onBlur}
        buttonLabel={buttonLabel ?? (mode === 'file' ? t('pickFileOn', { name: owner }) : t('pickFolderOn', { name: owner }))}
        // A file is chosen from the folder it is in (or the one last chosen from); a folder from itself.
        browse={() =>
          void pick({
            title: label,
            mode,
            target,
            start: value === '' ? undefined : mode === 'file' ? (splitPath(value)?.parent ?? value) : value,
            select: mode === 'file' && value !== '' ? value : undefined,
          }).then((chosen) => chosen !== null && onChange(chosen))
        }
      />
    </Field>
  )
}
