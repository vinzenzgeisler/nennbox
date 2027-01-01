import { useEffect, useState } from 'react';
import { z } from 'zod';
import {
  MessageTemplateRecordSchema,
  MessageTemplateSchema,
  type MessageTemplateRecord,
} from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppSelect,
  AppTextarea,
  AppTextInput,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';

const empty = { name: '', subject: '', text: '' };
/** Existing event template API only. Automatic status mail remains club-wide. */
export function EventTemplateSettings({ eventId }: { eventId: string }) {
  const canEdit = useSessionPermission('role:admin');
  const [items, setItems] = useState<MessageTemplateRecord[]>([]);
  const [draft, setDraft] = useState(empty);
  const [selected, setSelected] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const path =
    '/admin/events/' + encodeURIComponent(eventId) + '/messages/templates';
  useEffect(() => {
    if (!eventId) return;
    const controller = new AbortController();
    void adminFetch(path, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = z
          .object({ items: z.array(MessageTemplateRecordSchema) })
          .parse(await response.json());
        if (!controller.signal.aborted) {
          setItems(data.items);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Vorlagen konnten nicht geladen werden.');
      });
    return () => controller.abort();
  }, [eventId, path]);
  const template = items.find((item) => item.id === selected);
  const inherited = template?.eventId === null;
  const save = async () => {
    if (!loaded || busy || !canEdit || !eventId) return;
    const input = MessageTemplateSchema.safeParse({
      ...draft,
      eventId,
      ...(template?.eventId === eventId ? { id: template.id } : {}),
    });
    if (!input.success) {
      setError('Bitte Name, Betreff und Nachricht vollständig ausfüllen.');
      return;
    }
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const response = await adminFetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input.data),
      });
      if (!response.ok) throw new Error();
      const item = MessageTemplateRecordSchema.parse(await response.json());
      if (item.eventId !== eventId) throw new Error();
      setItems((current) => [
        ...current.filter((existing) => existing.id !== item.id),
        item,
      ]);
      setSelected(item.id);
      setSaved(true);
    } catch {
      setError('Vorlage konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };
  if (!eventId) return <AppNotice>Wähle zuerst eine Veranstaltung.</AppNotice>;
  return (
    <AppSection
      title="E-Mail-Vorlagen der Veranstaltung"
      description="Vorlagen für Nachrichten aus dieser Veranstaltung. Automatische Status-E-Mails werden getrennt auf Vereinsebene verwaltet."
    >
      {error && <AppNotice tone="error">{error}</AppNotice>}
      {!loaded && !error && <p role="status">Vorlagen werden geladen …</p>}
      {loaded && (
        <>
          <AppSelect
            label="Vorlage"
            value={selected}
            disabled={busy}
            onChange={(event) => {
              const id = event.target.value;
              const item = items.find((current) => current.id === id);
              setSelected(id);
              setDraft(
                item
                  ? {
                      name: item.name,
                      subject: item.subject,
                      text: item.textBody,
                    }
                  : empty,
              );
              setSaved(false);
              setError('');
            }}
          >
            <option value="">Neue Veranstaltungsvorlage</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.eventId === null ? ' · Vereinsvorlage' : ''}
              </option>
            ))}
          </AppSelect>
          <AppNotice>
            {inherited
              ? 'Vom Verein geerbt. Beim Speichern entsteht eine eigene Veranstaltungsvorlage; die Vereinsvorlage bleibt unverändert.'
              : 'Änderungen gelten nur für diese Veranstaltung.'}
          </AppNotice>
          <AppTextInput
            label="Name der Vorlage"
            value={draft.name}
            maxLength={120}
            disabled={!canEdit || busy}
            onChange={(event) => {
              setSaved(false);
              setDraft({ ...draft, name: event.target.value });
            }}
          />
          <AppTextInput
            label="Betreff"
            value={draft.subject}
            maxLength={998}
            disabled={!canEdit || busy}
            onChange={(event) => {
              setSaved(false);
              setDraft({ ...draft, subject: event.target.value });
            }}
          />
          <AppTextarea
            label="Nachricht"
            value={draft.text}
            maxLength={50000}
            disabled={!canEdit || busy}
            onChange={(event) => {
              setSaved(false);
              setDraft({ ...draft, text: event.target.value });
            }}
          />
          {canEdit && (
            <AppActions>
              <AppButton
                tone="primary"
                disabled={busy}
                onClick={() => void save()}
              >
                {busy
                  ? 'Wird gespeichert …'
                  : 'Veranstaltungsvorlage speichern'}
              </AppButton>
            </AppActions>
          )}
          {saved && <p role="status">Veranstaltungsvorlage gespeichert.</p>}
        </>
      )}
    </AppSection>
  );
}
