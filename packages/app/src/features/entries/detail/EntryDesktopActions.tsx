import type { ComponentProps } from 'react';
import {
  ActionGroup,
  Icon,
  NextStep,
  NextStepButton,
  RailAction,
} from '@nennbox/ui';
import { useSessionPermission } from '../../shell/SessionPermissions.js';
import { EntryActionRail, statusSteps } from './EntryActionRail.js';
import { dimensionAction } from './EntryDocumentsSection.js';
import { requestableUploads } from '../documents/documentLines.js';
import { canRecordPayment } from './entryDetailModel.js';

/** Desktop only: preserve the same capabilities and mutation callbacks as the phone rail. */
export function EntryDesktopActions(
  props: ComponentProps<typeof EntryActionRail> & {
    onRequestDocuments?: (() => void) | undefined;
  },
) {
  const {
    entry,
    workflow,
    busy,
    onStatus,
    onMessage,
    onRequestDocument,
    onAdminAction,
    onDimension,
    onPassenger,
    onPayment,
    onVerify,
  } = props;
  const canWrite = useSessionPermission('entry:write');
  const canInspect = useSessionPermission('entry:inspect');
  const canPay =
    useSessionPermission('payment:write') && canRecordPayment(entry);
  const canVerify = canWrite && entry.verificationStatus !== 'verified';
  const { primary, others } = statusSteps(entry, workflow);
  const missing = requestableUploads(entry);
  const request = onMessage && onRequestDocument && missing[0];
  const allowed = (action: string) => entry.availableActions?.includes(action);
  const note = allowed('note:internal') || allowed('note:driver');
  const changeClass =
    allowed('change_class') ||
    entry.availableActions?.some((action) =>
      action.startsWith('change_class:'),
    );
  const onSite = (entry.statusProjection?.dimensions ?? []).flatMap((item) => {
    const action = dimensionAction(item);
    return canInspect && action && item.required ? [action] : [];
  });
  return (
    <section className="nb-entry-sidebar-actions" aria-label="Aktionen">
      <h2>Aktionen</h2>
      {(request || primary) && (
        <NextStep
          label="Nächster Schritt"
          action={
            <NextStepButton
              disabled={busy}
              onClick={() =>
                request
                  ? props.onRequestDocuments
                    ? props.onRequestDocuments()
                    : onRequestDocument!(request)
                  : onStatus(primary!)
              }
            >
              <Icon name={request ? 'document' : 'check'} />
              {request ? 'Unterlagen anfordern' : primary?.label}
            </NextStepButton>
          }
          hint={
            request
              ? missing.map((line) => line.label).join(', ') + ' fehlen.'
              : undefined
          }
        />
      )}
      {(onMessage || note) && (
        <ActionGroup title="Kommunikation">
          {onMessage && allowed('message') && (
            <RailAction
              icon={<Icon name="mail" />}
              disabled={busy}
              onClick={onMessage}
            >
              Nachricht schreiben
            </RailAction>
          )}
          {note && (
            <RailAction
              icon={<Icon name="note" />}
              disabled={busy}
              onClick={() => onAdminAction('note')}
            >
              Notiz hinzufügen
            </RailAction>
          )}
          {onRequestDocument &&
            onMessage &&
            missing.map((line) => (
              <RailAction
                key={line.key}
                icon={<Icon name="document" />}
                disabled={busy}
                onClick={() => onRequestDocument(line)}
              >
                {line.label} nachfordern
              </RailAction>
            ))}
        </ActionGroup>
      )}
      {onSite.length > 0 && (
        <ActionGroup title="Vor Ort">
          {onSite.map((action) => (
            <RailAction
              key={action.dimension}
              icon={<Icon name="approval" />}
              disabled={busy}
              onClick={() => onDimension(action)}
            >
              {action.label}
            </RailAction>
          ))}
        </ActionGroup>
      )}
      {(changeClass ||
        canVerify ||
        allowed('passenger:add') ||
        allowed('passenger:link')) && (
        <ActionGroup title="Verwalten">
          {changeClass && (
            <RailAction
              icon={<Icon name="tag" />}
              disabled={busy}
              onClick={() => onAdminAction('change_class')}
            >
              Klasse ändern
            </RailAction>
          )}
          {canVerify && (
            <RailAction
              icon={<Icon name="check" />}
              disabled={busy}
              onClick={onVerify}
            >
              E-Mail verifizieren
            </RailAction>
          )}
          {allowed('passenger:add') && (
            <RailAction
              icon={<Icon name="person" />}
              disabled={busy}
              onClick={() => onPassenger('add')}
            >
              Beifahrer nachmelden
            </RailAction>
          )}
          {allowed('passenger:link') && (
            <RailAction
              icon={<Icon name="link" />}
              disabled={busy}
              onClick={() => onPassenger('link')}
            >
              Persönlichen Link erstellen
            </RailAction>
          )}
        </ActionGroup>
      )}
      {(primary || others.length > 0 || canPay || allowed('adjust_amount')) && (
        <ActionGroup title="Zulassung & Betrag">
          {[...(primary ? [primary] : []), ...others].map((step) => (
            <RailAction
              key={step.to}
              icon={<Icon name={step.danger ? 'warning' : 'switch'} />}
              tone={step.danger ? 'danger' : 'default'}
              disabled={busy}
              onClick={() => onStatus(step)}
            >
              {step.label}
            </RailAction>
          ))}
          {canPay && (
            <RailAction
              icon={<Icon name="payment" />}
              disabled={busy}
              onClick={onPayment}
            >
              Zahlung erfassen
            </RailAction>
          )}
          {allowed('adjust_amount') && (
            <RailAction
              icon={<Icon name="amount" />}
              disabled={busy}
              onClick={() => onAdminAction('adjust_amount')}
            >
              Betrag anpassen
            </RailAction>
          )}
        </ActionGroup>
      )}
      {allowed('delete') && (
        <div className="nb-entry-danger-actions">
          <ActionGroup title="Weitere Aktionen" hideTitle>
            <RailAction
              icon={<Icon name="trash" />}
              tone="danger"
              disabled={busy}
              onClick={() => onAdminAction('delete')}
            >
              Nennung löschen …
            </RailAction>
          </ActionGroup>
        </div>
      )}
    </section>
  );
}
