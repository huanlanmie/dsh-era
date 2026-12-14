import { Component, type ErrorInfo, type ReactNode } from 'react'
import { describeError } from '../api.ts'
import type { Translate } from '../locales.ts'
import styles from '../EraPanel.module.css'

interface Props {
  children: ReactNode
  /** Changing it gives the page a fresh start (another page was opened). */
  resetKey: string
  onLeave: () => void
  t: Translate
}

interface State {
  failed: string | null
}

/**
 * Keeps a page's own failure to that page. The panel is one of several slots in the host's main
 * area: an error nobody catches there is allowed to unmount the whole area, chat included. Here
 * the navigation stays, the other pages stay, and this one says what went wrong and offers to
 * open again.
 */
export class PageBoundary extends Component<Props, State> {
  state: State = { failed: null }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: describeError(error) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    // The console keeps what React itself says about it (component stack included).
    console.error('[era] a page failed to render', error, info.componentStack)
  }

  componentDidUpdate(previous: Props): void {
    if (previous.resetKey !== this.props.resetKey && this.state.failed !== null) this.setState({ failed: null })
  }

  render(): ReactNode {
    const failed = this.state.failed
    if (failed === null) return this.props.children
    const { t } = this.props
    return (
      <div className={styles.pageCrash} role="alert" data-testid="era-page-crashed">
        <h1>{t('crashedTitle')}</h1>
        <p className={styles.muted}>{t('crashedBody')}</p>
        <pre className={styles.pre}>{failed}</pre>
        <div className={styles.row}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={() => {
              // Back to the desk with nothing half prepared: that is the state every page can open from.
              this.props.onLeave()
              this.setState({ failed: null })
            }}
          >
            {t('crashedBack')}
          </button>
          <button type="button" className={styles.button} onClick={() => this.setState({ failed: null })}>
            {t('crashedRetry')}
          </button>
        </div>
      </div>
    )
  }
}
