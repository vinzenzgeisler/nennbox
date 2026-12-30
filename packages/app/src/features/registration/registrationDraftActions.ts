import { RegistrationDraftSchema } from '@nennbox/contracts';
import type { RegistrationModel } from './RegistrationModel.js';
export function createRegistrationDraftActions(
  model: RegistrationModel,
  organizationId: string,
  eventSlug: string,
) {
  const {
    values,
    vehicles,
    accepted,
    customAnswers,
    setDraftMessage,
    setSavingDraft,
    locale,
    setStep,
    steps,
    formRef,
    setCustomAnswers,
    setUploadedNames,
  } = model;
  async function saveDraft() {
    if (model.preview) return;
    const draft = RegistrationDraftSchema.safeParse({
      ...values,
      vehicles,
      accepted,
      customAnswers,
    });
    if (!draft.success || !values.email) {
      setDraftMessage(
        locale === 'de'
          ? 'Der Entwurf konnte noch nicht gesendet werden. Bitte prüfe deine Angaben.'
          : 'The draft could not be sent yet. Please check your details.',
      );
      if (
        !values.email ||
        (!draft.success &&
          draft.error.issues.some((issue) => issue.path[0] === 'email'))
      ) {
        setStep(steps.findIndex((item) => item.id === 'driver'));
        requestAnimationFrame(() => {
          const email = formRef.current?.querySelector<HTMLInputElement>(
            'input[autocomplete="email"]',
          );
          email?.dispatchEvent(new Event('blur'));
          email?.focus();
        });
      }
      return;
    }
    setSavingDraft(true);
    setDraftMessage('');
    try {
      const response = await fetch(
        `/public/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventSlug)}/registration/drafts`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            eventSlug,
            language: locale,
            draft: draft.data,
          }),
        },
      );
      if (!response.ok) throw new Error();
      const savedAt = new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());
      setDraftMessage(
        locale === 'de'
          ? `Entwurfsanfrage übermittelt · ${savedAt}`
          : `Draft request sent · ${savedAt}`,
      );
    } catch {
      setDraftMessage(
        locale === 'de'
          ? 'Der Entwurf konnte nicht gesendet werden. Deine Eingaben bleiben erhalten. Bitte versuche es erneut.'
          : 'The draft could not be sent. Your entries are retained. Please try again.',
      );
    } finally {
      setSavingDraft(false);
    }
  }

  async function uploadCustomField(fieldKey: string, file: File) {
    if (model.preview) return;
    const form = new FormData();
    form.set('file', file);
    try {
      const response = await fetch(
        `/public/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventSlug)}/registration/custom-fields/${encodeURIComponent(fieldKey)}/upload`,
        { method: 'POST', body: form },
      );
      if (!response.ok) throw new Error();
      const uploaded = (await response.json()) as {
        objectId: string;
        uploadToken: string;
      };
      setCustomAnswers((old) => ({ ...old, [fieldKey]: uploaded }));
      setUploadedNames((old) => ({ ...old, [fieldKey]: file.name }));
    } catch {
      throw new Error('registration-upload-failed');
    }
  }

  return { saveDraft, uploadCustomField };
}
