import { noStore } from './no-store.js';
import type { ApiRoutesContext } from './context.js';

/** A memory session is intentionally not interchangeable with a group portal session. */
export function registerParticipantMemoryManageRoute({
  app,
  deps,
  resolvePublicContext,
}: ApiRoutesContext) {
  const memory = deps.participantMemory;
  if (!memory?.manage) return;
  app.get('/public/participant-memory/manage', async (c) => {
    noStore(c);
    const context = await resolvePublicContext(c.req.raw);
    const token = c.req
      .header('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('participant_memory_session='))
      ?.slice('participant_memory_session='.length);
    if (!context || !token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      return c.json({ error: 'Not available' }, 404);
    const identity = await memory.session(context, token);
    const view =
      identity && identity.organizationId === context.organizationId
        ? await memory.manage!(context, identity)
        : null;
    return view ? c.json(view) : c.json({ error: 'Not available' }, 404);
  });
}
