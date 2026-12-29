import {
  ParticipantMemoryManagementSchema,
  ParticipantMemoryViewSchema,
} from '@nennbox/contracts';

export const memoryUrl = '/public/participant-memory';
export class MemoryError extends Error {
  constructor(readonly status: number) {
    super('Memory request failed');
  }
}
export async function memoryJson(path = '', body?: unknown) {
  const response = await fetch(memoryUrl + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) throw new MemoryError(response.status);
  return response.json();
}
export const loadMemoryManagement = async () =>
  ParticipantMemoryManagementSchema.parse(await memoryJson('/manage'));
export const loadMemoryOffer = async (eventSlug: string) =>
  ParticipantMemoryViewSchema.parse(
    await memoryJson(`?eventSlug=${encodeURIComponent(eventSlug)}`),
  );
