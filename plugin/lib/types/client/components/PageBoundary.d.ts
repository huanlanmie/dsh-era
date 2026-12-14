import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { Translate } from '../locales.ts';
interface Props {
    children: ReactNode;
    /** Changing it gives the page a fresh start (another page was opened). */
    resetKey: string;
    onLeave: () => void;
    t: Translate;
}
interface State {
    failed: string | null;
}
/**
 * Keeps a page's own failure to that page. The panel is one of several slots in the host's main
 * area: an error nobody catches there is allowed to unmount the whole area, chat included. Here
 * the navigation stays, the other pages stay, and this one says what went wrong and offers to
 * open again.
 */
export declare class PageBoundary extends Component<Props, State> {
    state: State;
    static getDerivedStateFromError(error: unknown): State;
    componentDidCatch(error: unknown, info: ErrorInfo): void;
    componentDidUpdate(previous: Props): void;
    render(): ReactNode;
}
export {};
