import type { InputHTMLAttributes, ReactElement, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { fieldProps } from './Field.tsx'

/**
 * Controls to use inside a `Field`: each takes the field's id and description, so the label, the
 * hint and the problem belong to the control for assistive technology as well as on screen.
 */

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement {
  return <input {...fieldProps()} {...props} />
}

export function SearchInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement {
  return <input type="search" {...fieldProps()} {...props} />
}

export function NumberInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement {
  return <input type="number" {...fieldProps()} {...props} />
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>): ReactElement {
  const { id, 'aria-describedby': describedBy, 'aria-invalid': invalid } = fieldProps()
  return <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid} {...props} />
}

export function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>): ReactElement {
  return <select {...fieldProps()} {...props} />
}

export function CheckInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement {
  return <input type="checkbox" {...fieldProps()} {...props} />
}
