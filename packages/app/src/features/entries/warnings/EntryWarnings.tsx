import { AppButton, AppNotice, HintLabel, Icon } from '@nennbox/ui';
import { warningEvidence, type EntryWarning } from './entryWarnings.js';

export function EntryWarnings({
  warnings = [],
  fields,
  compact = false,
}: {
  warnings?: EntryWarning[] | undefined;
  fields?: string[];
  compact?: boolean;
}) {
  const visible = warnings.filter(
    (warning) =>
      warning.severity === 'warning' &&
      (!fields || warning.fields.some((field) => fields.includes(field))),
  );
  if (!visible.length) return null;
  if (compact)
    return (
      <span
        aria-label={visible
          .map((warning) => `${warning.reason} (${warningEvidence(warning)})`)
          .join('; ')}
        title={visible
          .map((warning) => `${warning.reason} (${warningEvidence(warning)})`)
          .join('\n')}
      >
        <HintLabel>
          <Icon name="warning" />
          <span aria-hidden="true">{visible.length}</span>
          <span className="nb-visually-hidden">
            {visible.length} {visible.length === 1 ? 'Warnung' : 'Warnungen'}
          </span>
        </HintLabel>
      </span>
    );
  return (
    <div aria-label="Warnungen">
      {visible.map((warning) => (
        <AppNotice
          tone="warning"
          key={`${warning.ruleId}:${warning.entryId}:${warning.classId}`}
        >
          {warning.reason}
          <small> Betroffene Felder: {warningEvidence(warning)}</small>
        </AppNotice>
      ))}
    </div>
  );
}
export function EntryWarningsStatus({
  status,
  retry,
}: {
  status: 'idle' | 'loading' | 'ready' | 'error';
  retry: () => void;
}) {
  // Advisory reads must not move rows under the pointer during a double click.
  if (status === 'loading')
    return (
      <p aria-live="polite" className="nb-visually-hidden">
        Warnungen werden geladen …
      </p>
    );
  if (status !== 'error') return null;
  return (
    <AppNotice tone="warning">
      Warnungen konnten nicht geladen werden.
      <AppButton tone="ghost" onClick={retry}>
        Erneut versuchen
      </AppButton>
    </AppNotice>
  );
}
