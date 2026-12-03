import { AppButton, OnboardingField } from '@nennbox/ui';
import { EventSetupClasses } from '../event-setup/EventSetupClasses.js';
import type { SetupDraft } from '../event-setup/eventSetupApi.js';
export function LiveClasses({
  draft,
  setDraft,
  busy,
}: {
  draft: SetupDraft;
  setDraft: (
    update: SetupDraft | ((current: SetupDraft) => SetupDraft),
  ) => void;
  busy: boolean;
}) {
  return (
    <>
      <EventSetupClasses draft={draft} setDraft={setDraft} busy={busy} />
      {draft.classes.map((item, index) => (
        <OnboardingField
          key={index}
          label={`Kapazität Klasse ${index + 1}`}
          type="number"
          min="1"
          value={item.maxParticipants ?? ''}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              classes: current.classes.map((row, i) =>
                i === index
                  ? {
                      ...row,
                      maxParticipants: event.target.value
                        ? Number(event.target.value)
                        : null,
                    }
                  : row,
              ),
            }))
          }
        />
      ))}
      <AppButton
        type="button"
        onClick={() =>
          setDraft((current) => ({
            ...current,
            classes: [
              ...current.classes,
              { name: '', code: '', fee: '', vehicleType: 'car' },
            ],
          }))
        }
      >
        Klasse hinzufügen
      </AppButton>
    </>
  );
}
