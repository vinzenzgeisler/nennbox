import type { ReactNode } from 'react';
import { ParticipantCard } from './Participant.js';

export type ParticipantDocumentStatus =
  'missing' | 'uploaded' | 'rejected' | 'reviewed';

/** Two columns on desktop, one on phones; card spacing is owned here. */
export function ParticipantDocumentGrid({ children }: { children: ReactNode }) {
  return <div className="nb-participant-document-grid">{children}</div>;
}

/** Public document states use calm, sentence-case pills, never admin markers. */
export function ParticipantDocumentStatus({
  status,
  children,
}: {
  status: ParticipantDocumentStatus;
  children: ReactNode;
}) {
  return (
    <span className={`nb-participant-document-status is-${status}`}>
      {children}
    </span>
  );
}

export function ParticipantDocumentCard({
  title,
  context,
  status,
  statusLabel,
  children,
}: {
  title: string;
  context?: string;
  status: ParticipantDocumentStatus;
  statusLabel: string;
  children: ReactNode;
}) {
  return (
    <ParticipantCard title={title} eyebrow={context}>
      <ParticipantDocumentStatus status={status}>
        {statusLabel}
      </ParticipantDocumentStatus>
      {children}
    </ParticipantCard>
  );
}
