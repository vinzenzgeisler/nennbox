import { useState } from 'react';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppView,
  FormDialog,
} from '@nennbox/ui';
import {
  PaymentMethodImpactSchema,
  type PaymentMethodImpact,
} from '@nennbox/contracts';
import { RegistrationFormConfigPatchSchema } from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { RegistrationPaymentSettings } from '../registration/RegistrationPaymentSettings.js';
import {
  changedOverrides,
  invalidateRegistrationConfig,
  useRegistrationConfig,
} from '../registration/useRegistrationConfig.js';

type Notice = { text: string; tone: 'success' | 'error' };
type Impact = PaymentMethodImpact;

/** The server asks for a confirmation when a removed method still affects people who have to pay. */
async function readImpact(response: Response): Promise<Impact | null> {
  if (response.status !== 409) return null;
  const body: unknown = await response.json().catch(() => null);
  const preview = body as {
    error?: string;
    preview?: { impact?: unknown };
  } | null;
  if (preview?.error !== 'payment-change-confirmation-required') return null;
  const impact = PaymentMethodImpactSchema.safeParse(preview.preview?.impact);
  return impact.success ? impact.data : null;
}

/**
 * Payment methods and refund rule of one event, in the event setup next to the
 * organizer and bank details. Saves the event's own override; what the event does
 * not override stays with the organization default.
 */
export function EventPaymentSettings({ eventId }: { eventId: string }) {
  const { config, overrides, setOverrides, loaded, error } =
    useRegistrationConfig(eventId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [impact, setImpact] = useState<Impact | null>(null);
  if (error)
    return (
      <AppNotice tone="error">
        {error} Die Zahlungseinstellungen lassen sich so nicht ändern. Bitte
        öffne die Ansicht erneut.
      </AppNotice>
    );
  if (!loaded)
    return <p role="status">Zahlungseinstellungen werden geladen …</p>;
  const save = async (confirmed = false) => {
    if (busy) return;
    if (problem) {
      setShowProblems(true);
      setNotice({ text: problem, tone: 'error' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const path = `/admin/events/${encodeURIComponent(eventId)}/registration-form-config`;
      // This editor stays mounted while Formularfelder saves the same resource.
      // Preserve its latest fields instead of writing the original loaded copy.
      const latest = await adminFetch(path, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!latest.ok && latest.status !== 404) throw new Error();
      const patch =
        latest.status === 404
          ? {}
          : RegistrationFormConfigPatchSchema.parse(
              (await latest.json()).config,
            );
      if (overrides.payments === undefined) delete patch.payments;
      else patch.payments = overrides.payments;
      const response = await adminFetch(
        confirmed ? `${path}?confirm=payment-change` : path,
        {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(patch),
        },
      );
      const pending = await readImpact(response.clone());
      if (pending) {
        setImpact(pending);
        return;
      }
      if (!response.ok) throw new Error();
      invalidateRegistrationConfig();
      setImpact(null);
      setNotice({
        text: 'Zahlungseinstellungen gespeichert.',
        tone: 'success',
      });
    } catch {
      setNotice({
        text: 'Zahlungseinstellungen konnten nicht gespeichert werden.',
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <AppView className="nb-event-payment-settings">
      <p>
        {overrides.payments === undefined
          ? 'Zahlungsarten und Erstattungsregel werden von der Organisation übernommen.'
          : 'Für diese Veranstaltung gelten eigene Zahlungsarten und eine eigene Erstattungsregel.'}
      </p>
      <RegistrationPaymentSettings
        key={resetCount}
        config={config}
        updateConfig={(updater) =>
          setOverrides((current) =>
            changedOverrides(current, config, updater(config)),
          )
        }
        onRefundProblem={setProblem}
        showProblems={showProblems}
      />
      <AppActions>
        <AppButton
          type="button"
          tone="secondary"
          disabled={busy || overrides.payments === undefined}
          onClick={() => {
            setOverrides((current) => {
              const next = { ...current };
              delete next.payments;
              return next;
            });
            setResetCount((value) => value + 1);
            setNotice(null);
          }}
        >
          Zahlungsarten und Erstattungsregel von Organisation übernehmen
        </AppButton>
        <AppButton
          type="button"
          tone="primary"
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? 'Wird gespeichert …' : 'Zahlungseinstellungen speichern'}
        </AppButton>
        {notice && <AppNotice tone={notice.tone}>{notice.text}</AppNotice>}
      </AppActions>
      <FormDialog
        open={impact !== null}
        title="Zahlungsart wirklich ändern?"
        message={
          impact
            ? `Die Änderung betrifft ${impact.openInvoices} offene Rechnung(en) von ${impact.participants} Zahler(n)${impact.pendingCheckouts ? `, ${impact.pendingCheckouts} Online-Zahlung(en) laufen gerade` : ''}${impact.openCashSessions ? `, ${impact.openCashSessions} offene Kassensitzung(en)` : ''}${impact.openBankLines ? `, ${impact.openBankLines} nicht gebuchte Kontoauszugsposten` : ''}. Bereits begonnene Zahlungen bleiben buchbar. Offene Kassensitzungen lassen sich weiterhin abschließen.${impact.openBankLines ? ' Nicht gebuchte Kontoauszugsposten lassen sich weiterhin zuordnen oder ignorieren.' : ''} Die Änderung wird protokolliert.`
            : undefined
        }
        confirmLabel="Änderung bestätigen"
        cancelLabel="Abbrechen"
        closeLabel="Schließen"
        busy={busy}
        onClose={() => setImpact(null)}
        onConfirm={() => void save(true)}
      />
    </AppView>
  );
}
