import type { ReactElement } from 'react'

import styles from '../EraPanel.module.css'

interface DiffLine {
  kind: 'add' | 'del' | 'hunk' | 'meta' | 'ctx'
  text: string
}

function parseDiff(text: string): DiffLine[] {
  return text.split('\n').filter((line, index, all) => !(index === all.length - 1 && line === '')).map((line) => {
    if (line.startsWith('@@')) return { kind: 'hunk', text: line }
    if (line.startsWith('+')) return { kind: 'add', text: line.slice(1) }
    if (line.startsWith('-')) return { kind: 'del', text: line.slice(1) }
    if (line.startsWith('---') || line.startsWith('+++')) return { kind: 'meta', text: line }
    return { kind: 'ctx', text: line.startsWith(' ') ? line.slice(1) : line }
  })
}

/** A unified diff rendered line by line (additions and removals highlighted). */
export function DiffView({ text, emptyText }: { text: string; emptyText: string }): ReactElement {
  if (!text.trim()) return <p className={styles.muted}>{emptyText}</p>
  const lines = parseDiff(text)
  return (
    <pre className={styles.diff}>
      {lines.map((line, index) => (
        <div key={index} className={`${styles.diffLine} ${styles[`diff_${line.kind}`] ?? ''}`}>
          {line.text}
        </div>
      ))}
    </pre>
  )
}
