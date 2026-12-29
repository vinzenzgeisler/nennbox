import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type {
  MessageCampaignRecord,
  MessageRecipientFilter,
  MessageRecipientPreview,
  MessageRenderedPreview,
  MessageTemplateRecord,
} from '@nennbox/contracts';
import { EventClassSchema } from '@nennbox/contracts';
import { z } from 'zod';
import { MessageApiError, messagesApi } from './messagesApi.js';

type Data<T> = { value: T; loading: boolean; error: string };
function useRequest<T>(
  eventId: string,
  revision: number,
  key: string,
  initial: T,
  load: (signal: AbortSignal) => Promise<T>,
): Data<T> {
  const requestKey = `${eventId}:${key}`;
  const [data, setData] = useState<{ key: string; value: T; error: string }>({
    key: '',
    value: initial,
    error: '',
  });
  const generation = useRef(0);
  const loadCurrent = useEffectEvent(load);
  const failCurrent = useEffectEvent((error: unknown) => {
    setData((current) => ({
      key: requestKey,
      value: current.key === requestKey ? current.value : initial,
      error:
        error instanceof MessageApiError
          ? `${error.message}${error.details.length ? `: ${error.details.join(', ')}` : ''}`
          : 'Die Daten konnten nicht geladen werden.',
    }));
  });
  useEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    if (eventId)
      void loadCurrent(controller.signal)
        .then((value) => {
          if (!controller.signal.aborted && generation.current === current)
            setData({ key: requestKey, value, error: '' });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && generation.current === current)
            failCurrent(error);
        });
    return () => {
      controller.abort();
      generation.current = current + 1;
    };
  }, [eventId, requestKey, revision]);
  return data.key === requestKey
    ? { value: data.value, loading: false, error: data.error }
    : { value: initial, loading: Boolean(eventId), error: '' };
}
const emptyRecipients: MessageRecipientPreview = { count: 0, recipients: [] };
export function useMessagesData(
  eventId: string,
  recipients: MessageRecipientFilter,
  subject: string,
  text: string,
  revision: number,
) {
  const filterKey = JSON.stringify(recipients);
  const candidates = useRequest(
    eventId,
    revision,
    JSON.stringify({ ...recipients, entryIds: [] }),
    emptyRecipients,
    (signal) =>
      messagesApi.recipients(eventId, { ...recipients, entryIds: [] }, signal),
  );
  const selection = useRequest(
    eventId,
    revision,
    filterKey,
    emptyRecipients,
    (signal) => messagesApi.recipients(eventId, recipients, signal),
  );
  const classes = useRequest<z.infer<typeof EventClassSchema>[]>(
    eventId,
    revision,
    'classes',
    [],
    (signal) => messagesApi.classes(eventId, signal),
  );
  const templates = useRequest<MessageTemplateRecord[]>(
    eventId,
    revision,
    'templates',
    [],
    (signal) => messagesApi.templates(eventId, signal),
  );
  const campaigns = useRequest<MessageCampaignRecord[]>(
    eventId,
    revision,
    'campaigns',
    [],
    (signal) => messagesApi.campaigns(eventId, signal),
  );
  const workflow = useRequest(
    eventId,
    revision,
    'workflow',
    [] as Array<{ key: string; labels: { de: string } }>,
    (signal) => messagesApi.workflow(eventId, signal),
  );
  const paymentSelection = useRequest(
    eventId,
    revision,
    filterKey + ':open',
    emptyRecipients,
    (signal) =>
      recipients.payment !== 'any' && recipients.payment !== 'open'
        ? Promise.resolve(emptyRecipients)
        : messagesApi.recipients(
            eventId,
            { ...recipients, payment: 'open', additionalAddresses: [] },
            signal,
          ),
  );
  const verificationSelection = useRequest(
    eventId,
    revision,
    filterKey + ':unverified',
    emptyRecipients,
    (signal) =>
      recipients.emailVerified === true
        ? Promise.resolve(emptyRecipients)
        : messagesApi.recipients(
            eventId,
            { ...recipients, emailVerified: false, additionalAddresses: [] },
            signal,
          ),
  );
  const rendered = useRequest<MessageRenderedPreview | null>(
    eventId,
    revision,
    `${filterKey}:${subject}:${text}:${selection.value.count}`,
    null,
    (signal) =>
      subject.trim() && text.trim() && selection.value.count > 0
        ? messagesApi.render(eventId, recipients, subject, text, signal)
        : Promise.resolve(null),
  );
  return {
    candidates,
    selection,
    classes,
    templates,
    campaigns,
    rendered,
    workflow,
    paymentSelection,
    verificationSelection,
  };
}
