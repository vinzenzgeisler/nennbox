import { useEffect, useRef, type ReactNode } from 'react';
import { useCompactTouch } from '../compact-touch/useCompactTouch.js';
export function AdminWorkspace({
  navigation,
  header,
  children,
  inset = true,
  overlay,
}: {
  navigation: ReactNode;
  header: ReactNode;
  children: ReactNode;
  /** false lets the content run edge to edge, e.g. for WorkspaceSplit. */
  inset?: boolean;
  /** Fixed layers above the workspace, e.g. „Suchen und springen“. */
  overlay?: ReactNode;
}) {
  const compact = useCompactTouch();
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  // Sticky columns inside the scrolling main area size themselves to what is really visible
  // (the header takes its share of the viewport), so they never outgrow it and never drift.
  useEffect(() => {
    const root = rootRef.current;
    const main = mainRef.current;
    if (!root || !main || typeof ResizeObserver === 'undefined') return;
    const sync = () =>
      root.style.setProperty('--nb-workspace-main-h', `${main.clientHeight}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(main);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={rootRef}
      className="nb-admin-workspace"
      {...(compact ? { 'data-compact': '' } : {})}
    >
      {navigation}
      <div className="nb-admin-workspace-body">
        {header}
        <main
          ref={mainRef}
          className={`nb-admin-workspace-main${inset ? ' is-inset' : ''}`}
        >
          {children}
        </main>
      </div>
      {overlay}
    </div>
  );
}
