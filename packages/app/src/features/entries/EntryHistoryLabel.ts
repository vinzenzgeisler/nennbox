import type { WorkflowView } from './AdminEntriesModel.js';
import { challengeLockTitle } from './detail/entryChallenge.js';

/** Items of the participant's security question; the short preview folds them into one line. */
export const isChallengeLabel = (label: string) =>
  label === 'portal_challenge_failed' || label === 'portal_challenge_locked';

export function challengeSummaryLabel(
  items: ReadonlyArray<{ label: string; count?: number | undefined }>,
) {
  const wrong = items
    .filter((item) => item.label === 'portal_challenge_failed')
    .reduce((sum, item) => sum + (item.count ?? 1), 0);
  const locked = items.find((item) => item.label === 'portal_challenge_locked');
  if (locked) return challengeLockTitle(locked.count ?? wrong);
  return `Sicherheitsabfrage: ${wrong === 1 ? '1 falsche Antwort' : `${wrong} falsche Antworten`}`;
}

const lifecycleLabels: Record<string, string> = {
  acceptance: 'Nennung',
  verification: 'E-Mail-Prüfung',
  technical_inspection: 'Technische Abnahme',
  waiver: 'Haftverzicht',
  payment: 'Zahlung',
};
const statusLabels: Record<string, string> = {
  pending: 'Offen',
  open: 'Offen',
  accepted: 'Zugelassen',
  confirmed: 'Zugelassen',
  rejected: 'Abgelehnt',
  waitlisted: 'Warteliste',
  withdrawn: 'Zurückgezogen',
  unverified: 'Unbestätigt',
  verified: 'Verifiziert',
  f_pending: 'Haftverzicht ausstehend',
  f_signed: 'Haftverzicht unterschrieben',
  bf_signed: 'Beifahrer-Haftverzicht unterschrieben',
};
const statusText = (value: string, workflow: WorkflowView | null) =>
  workflow?.statuses.find((item) => (item.id ?? item.key) === value)?.labels
    .de ??
  statusLabels[value] ??
  'Status aktualisiert';

export function formatEntryHistoryLabel(
  kind: 'entry' | 'status' | 'payment' | 'email',
  label: string,
  workflow: WorkflowView | null,
  count?: number,
) {
  if (kind === 'payment')
    return label === 'reversal' ? 'Zahlung zurückgenommen' : 'Zahlung erfasst';
  if (kind === 'email') {
    const [, state = ''] = label.split(': ');
    return state === 'sent' ? 'E-Mail gesendet' : 'E-Mail aktualisiert';
  }
  if (isChallengeLabel(label)) return challengeSummaryLabel([{ label, count }]);
  const match = /^([^:]+): (.+) → (.+)$/.exec(label);
  if (!match)
    return kind === 'entry' ? 'Nennung aktualisiert' : 'Status aktualisiert';
  const [, key, from, to] = match;
  const transition = lifecycleLabels[key!] ?? 'Status';
  return `${transition}: ${statusText(from!, workflow)} → ${statusText(to!, workflow)}`;
}

type HistoryItem = {
  id: string;
  kind: 'entry' | 'status' | 'payment' | 'email';
  label: string;
  occurredAt: string;
  count?: number | undefined;
};

/**
 * The last three real events, newest first. The security-question items
 * (one per window) are folded into one extra line so that they never push
 * real events out of "Zuletzt".
 */
export function recentHistory(
  history: ReadonlyArray<HistoryItem>,
  workflow: WorkflowView | null,
): Array<{ id: string; text: string; occurredAt: string }> {
  const byTime = (a: { occurredAt: string }, b: { occurredAt: string }) =>
    b.occurredAt.localeCompare(a.occurredAt);
  const real = history.filter((item) => !isChallengeLabel(item.label));
  const challenge = history.filter((item) => isChallengeLabel(item.label));
  const lines = [...real]
    .sort(byTime)
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      text: formatEntryHistoryLabel(
        item.kind,
        item.label,
        workflow,
        item.count,
      ),
      occurredAt: item.occurredAt,
    }));
  if (challenge.length) {
    const newest = [...challenge].sort(byTime)[0]!;
    lines.push({
      id: newest.id,
      text: challengeSummaryLabel(challenge),
      occurredAt: newest.occurredAt,
    });
  }
  return lines.sort(byTime);
}

export function formatEntryHistoryActor(actor: string) {
  if (
    /https?:\/\//i.test(actor) ||
    /\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/i.test(actor)
  )
    return 'Veranstalter';
  return actor === 'System' ? 'System' : actor;
}
