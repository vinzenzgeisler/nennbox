import { Button } from '@nennbox/ui';
import type { RegistrationActions } from './RegistrationActions.js';
import type { RegistrationModel } from './RegistrationModel.js';
export function RegistrationFooter({
  model,
  actions,
}: {
  model: RegistrationModel;
  actions: RegistrationActions;
}) {
  const { locale, step, steps, submitting, savingDraft, setStep, t } = model;
  const de = locale === 'de';
  return (
    <div className="registration-footer">
      <div className="registration-draft-action">
        <Button
          type="button"
          variant="text"
          disabled={savingDraft}
          onClick={() => void actions.saveDraft()}
        >
          {savingDraft
            ? de
              ? 'Entwurf wird gesendet …'
              : 'Sending draft …'
            : de
              ? 'Zwischenspeichern'
              : 'Save for later'}
        </Button>
      </div>
      <div className="registration-actions">
        {step > 0 ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStep(step - 1)}
          >
            {t.previous}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" form="registration-form" disabled={submitting}>
          {submitting
            ? t.sending
            : step === steps.length - 1
              ? t.submit
              : de
                ? 'Weiter'
                : 'Continue'}
        </Button>
      </div>
    </div>
  );
}
