import { OnSitePaymentSetting } from '../payments/OnSitePaymentSetting.js';
import { LegalEnablingHint } from '../legal/LegalEnablingHint.js';
import {
  AppCheckbox,
  AppSelectionList,
  AppNotice,
  AppOptionCard,
  AppOptionCards,
  AppSection,
  AppChip,
} from '@nennbox/ui';
import type { RegistrationFormConfig } from '@nennbox/contracts';
import { RegistrationRefundSettings } from './RegistrationRefundSettings.js';
import { CheckoutLifetimeField } from './CheckoutLifetimeField.js';
import { usePaymentProvider } from './usePaymentProvider.js';

const methods = [
  ['card', 'Karte (inkl. Apple Pay und Google Pay)'],
  ['paypal', 'PayPal'],
  ['klarna', 'Klarna'],
] as const;

/** The payment settings with the checkout lifetime set, or removed to fall back to the default. */
function withCheckoutLifetime(
  payments: RegistrationFormConfig['payments'],
  minutes: number | undefined,
): RegistrationFormConfig['payments'] {
  const next = { ...payments };
  if (minutes === undefined) delete next.checkoutLifetimeMinutes;
  else next.checkoutLifetimeMinutes = minutes;
  return next;
}

export function RegistrationPaymentSettings({
  config,
  updateConfig,
  onRefundProblem,
  showProblems,
}: {
  config: RegistrationFormConfig;
  updateConfig: (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => void;
  /** Reports what keeps the refund rule from being saved (null when it is complete). */
  onRefundProblem?: (problem: string | null) => void;
  showProblems?: boolean;
}) {
  const provider = usePaymentProvider();
  const { onlineEnabled, onlineMethods } = config.payments;
  const restricted = onlineMethods.length > 0;
  const setPayments = (change: Partial<RegistrationFormConfig['payments']>) =>
    updateConfig((current) => ({
      ...current,
      payments: { ...current.payments, ...change },
    }));
  const toggleMethod = (
    method: (typeof methods)[number][0],
    enabled: boolean,
  ) => {
    const next = enabled
      ? [...onlineMethods, method]
      : onlineMethods.filter((item) => item !== method);
    // Unticking the last method would silently hand the choice back to Stripe.
    if (next.length > 0) setPayments({ onlineMethods: next });
  };
  return (
    <AppSection
      role="group"
      title="Zahlungsarten für diese Veranstaltung"
      description="Wähle, wie Teilnehmende ihr Startgeld bezahlen."
    >
      <AppSection
        title="Überweisung"
        appearance="card"
        status={
          <AppChip>{config.payments.bankTransfer ? 'Aktiv' : 'Aus'}</AppChip>
        }
        description="Bankdaten stehen auf der Zahlungsaufforderung."
      >
        <AppCheckbox
          label="Überweisung anbieten"
          checked={config.payments.bankTransfer}
          onChange={(event) =>
            setPayments({ bankTransfer: event.target.checked })
          }
        />
        <p>
          Die Bankverbindung gilt für die Organisation. Überweisung ist für
          Teilnehmende nur mit hinterlegter Bankverbindung verfügbar.
        </p>
      </AppSection>
      <AppSection
        title="Onlinezahlung"
        appearance="card"
        status={<AppChip>{onlineEnabled ? 'Aktiv' : 'Aus'}</AppChip>}
        description="Karte und weitere Zahlungsarten über Stripe."
      >
        <AppCheckbox
          label="Online bezahlen anbieten (Stripe)"
          checked={onlineEnabled}
          onChange={(event) =>
            setPayments({ onlineEnabled: event.target.checked })
          }
        />
        {onlineEnabled && provider && !provider.configured && (
          <AppNotice
            tone="warning"
            title="Stripe ist auf diesem Server nicht eingerichtet"
          >
            Online-Zahlung ist eingeschaltet, aber der Server hat keine
            Stripe-Schlüssel (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET und
            STRIPE_PUBLISHABLE_KEY) oder keine CANONICAL_BASE_URL. Teilnehmende
            sehen die Option erst, wenn der Betreiber sie hinterlegt hat.
            Anleitung: docs/self-hosting/stripe-payments.md.
          </AppNotice>
        )}
        {onlineEnabled && provider?.configured && provider.mode === 'test' && (
          <AppNotice tone="info" title="Stripe läuft im Testmodus">
            Zahlungen mit Testkarten sind möglich und es wird kein echtes Geld
            bewegt. Für den Echtbetrieb braucht der Server die Live-Schlüssel.
          </AppNotice>
        )}
        {onlineEnabled && (
          <AppOptionCards label="Welche Zahlungsarten bietet der Checkout an?">
            <AppOptionCard
              name="online-method-mode"
              label="Stripe entscheidet (empfohlen)"
              description="Es erscheinen die Zahlungsarten, die du im Stripe-Dashboard unter „Zahlungsmethoden“ aktiviert hast, passend zu Land, Betrag und Gerät (zum Beispiel Karte, Apple Pay, Google Pay, PayPal). Änderungen im Dashboard gelten sofort, ohne dass du hier etwas anpasst."
              checked={!restricted}
              onChange={() => setPayments({ onlineMethods: [] })}
            />
            <AppOptionCard
              name="online-method-mode"
              label="Nur bestimmte Zahlungsarten anbieten"
              description="Der Checkout zeigt nur die gewählten Arten. Eine Art erscheint trotzdem nur, wenn sie auch im Stripe-Dashboard aktiviert ist."
              checked={restricted}
              onChange={() => setPayments({ onlineMethods: ['card'] })}
            />
          </AppOptionCards>
        )}
        {onlineEnabled && restricted && (
          <AppSelectionList label="Erlaubte Zahlungsarten">
            {methods.map(([method, label]) => (
              <AppCheckbox
                key={method}
                label={label}
                checked={onlineMethods.includes(method)}
                onChange={(event) => toggleMethod(method, event.target.checked)}
              />
            ))}
          </AppSelectionList>
        )}
        {onlineEnabled && restricted && (
          <p>
            Apple Pay und Google Pay sind Wallets der Zahlungsart Karte. Sie
            erscheinen nur, wenn sie im Stripe-Dashboard aktiviert sind und das
            Gerät sie unterstützt. Für Apple Pay im eingebetteten Checkout muss
            die Zahlungsdomain in Stripe registriert sein. BLIK gibt es nur in
            PLN und wird bei Zahlungen in Euro nicht angeboten.
          </p>
        )}
        {onlineEnabled && (
          <CheckoutLifetimeField
            value={config.payments.checkoutLifetimeMinutes}
            onChange={(minutes) =>
              updateConfig((current) => ({
                ...current,
                payments: withCheckoutLifetime(current.payments, minutes),
              }))
            }
          />
        )}
      </AppSection>
      <OnSitePaymentSetting
        enabled={config.payments.onSite ?? false}
        onChange={(onSite) => setPayments({ onSite })}
      />
      <LegalEnablingHint kind="privacy" />
      <AppSection
        title="Erstattung"
        appearance="card"
        description="Regeln für Absagen und abgelehnte Nennungen."
      >
        <RegistrationRefundSettings
          config={config}
          updateConfig={updateConfig}
          {...(onRefundProblem ? { onProblem: onRefundProblem } : {})}
          {...(showProblems ? { showProblems } : {})}
        />
      </AppSection>
    </AppSection>
  );
}
