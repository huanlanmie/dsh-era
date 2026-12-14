import type { InputHTMLAttributes, ReactElement, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
/**
 * Controls to use inside a `Field`: each takes the field's id and description, so the label, the
 * hint and the problem belong to the control for assistive technology as well as on screen.
 */
export declare function TextInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement;
export declare function SearchInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement;
export declare function NumberInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement;
export declare function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>): ReactElement;
export declare function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>): ReactElement;
export declare function CheckInput(props: InputHTMLAttributes<HTMLInputElement>): ReactElement;
