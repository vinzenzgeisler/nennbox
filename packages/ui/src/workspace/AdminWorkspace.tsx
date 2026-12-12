import type { ReactNode } from 'react';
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
  return (
    <div
      className="nb-admin-workspace"
      {...(compact ? { 'data-compact': '' } : {})}
    >
      {navigation}
      <div className="nb-admin-workspace-body">
        {header}
        <main className={`nb-admin-workspace-main${inset ? ' is-inset' : ''}`}>
          {children}
        </main>
      </div>
      {overlay}
    </div>
  );
}
