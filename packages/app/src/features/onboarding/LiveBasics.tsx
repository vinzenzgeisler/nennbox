import { OnboardingField } from '@nennbox/ui';
import { EventLanguageFields } from '../event-setup/EventLanguageFields.js';
import type { SetupDraft } from '../event-setup/eventSetupApi.js';

export function LiveBasics({
  draft,
  setDraft,
}: {
  draft: SetupDraft;
  setDraft: (update: (draft: SetupDraft) => SetupDraft) => void;
}) {
  return (
    <>
      <OnboardingField
        required
        label="Name der Veranstaltung"
        value={draft.name}
        onChange={(event) =>
          setDraft((current) => ({
            ...current,
            name: event.target.value,
            slug: slug(event.target.value),
          }))
        }
      />
      <OnboardingField
        required
        label="Link-Kürzel"
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        value={draft.slug}
        onChange={(event) =>
          setDraft((current) => ({ ...current, slug: event.target.value }))
        }
      />
      <OnboardingField
        required
        label="Beginn"
        type="date"
        value={draft.startsOn}
        onChange={(event) =>
          setDraft((current) => ({
            ...current,
            startsOn: event.target.value,
            endsOn: current.endsOn || event.target.value,
          }))
        }
      />
      <OnboardingField
        required
        label="Ende"
        type="date"
        min={draft.startsOn}
        value={draft.endsOn}
        onChange={(event) =>
          setDraft((current) => ({ ...current, endsOn: event.target.value }))
        }
      />
      <EventLanguageFields draft={draft} setDraft={setDraft} />
    </>
  );
}
function slug(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
