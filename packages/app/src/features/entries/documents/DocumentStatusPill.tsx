import { AppStatusPill, type AppStatus, type Status } from '@nennbox/ui';

const PILL: Record<Status, AppStatus> = {
  new: 'offen',
  in_progress: 'vor',
  missing: 'offen',
  done: 'zu',
  rejected: 'neg',
  not_relevant: 'ab',
  empty: 'ab',
};

/** The status pill of the detail design for a document, payment or waiver row. */
export function DocumentStatusPill({
  status,
  label,
}: {
  status: Status;
  label: string;
}) {
  return <AppStatusPill status={PILL[status]}>{label}</AppStatusPill>;
}
