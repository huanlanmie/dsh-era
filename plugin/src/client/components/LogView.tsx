import { useEffect, useRef, type ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import styles from '../EraPanel.module.css'

/**
 * The newest output of a running or finished entry. While `follow` is on the log scrolls to
 * what just arrived; the moment the user scrolls up, it stops moving and keeps the reading
 * position, and a button offers to go back to the newest output.
 */
export function LogView({
  text,
  follow,
  onFollow,
  live,
  t,
  testId,
}: {
  text: string
  follow: boolean
  onFollow: (follow: boolean) => void
  /** The run is still going, so more output may arrive. */
  live: boolean
  t: Translate
  testId?: string
}): ReactElement {
  const box = useRef<HTMLPreElement>(null)
  const newer = useRef(false)

  const atBottom = (element: HTMLPreElement): boolean => element.scrollTop + element.clientHeight >= element.scrollHeight - 8

  // New output goes by unnoticed while the user is reading above; otherwise it is scrolled to.
  useEffect(() => {
    const element = box.current
    if (element === null) return
    if (follow) element.scrollTop = element.scrollHeight
    else if (element.scrollHeight > element.clientHeight) newer.current = true
  }, [text, follow])

  return (
    <div className={styles.logWrap}>
      {live && (
        <div className={styles.logBar}>
          <label className={styles.inline}>
            <input type="checkbox" checked={follow} onChange={(event) => onFollow(event.target.checked)} />
            <span>{t('followLog')}</span>
          </label>
          {!follow && newer.current && (
            <button
              type="button"
              className={styles.link}
              onClick={() => {
                newer.current = false
                onFollow(true)
              }}
            >
              {t('backToLatest')}
            </button>
          )}
        </div>
      )}
      <pre
        ref={box}
        className={`${styles.pre} ${styles.preScroll} ${styles.log}`}
        data-testid={testId}
        onScroll={(event) => {
          if (!live) return
          const bottom = atBottom(event.currentTarget)
          if (bottom === follow) return
          if (!bottom) newer.current = false
          onFollow(bottom)
        }}
      >
        {text}
      </pre>
    </div>
  )
}
