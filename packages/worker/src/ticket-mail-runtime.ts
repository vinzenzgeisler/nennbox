import {
  createTicketInboundRepository,
  type Database,
} from '@nennbox/adapter-postgres';
import { ingestTicketMailbox } from './ticket-inbound.js';
import { createTicketImapPort } from './ticket-imap.js';
import type { TicketMailConfig } from './ticket-mail-config.js';
/** The configured interval is measured after each bounded poll; passes never overlap locally. */
export function startTicketMailRuntime(
  db: Database,
  config: TicketMailConfig,
  organizationId: string,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;
  const repository = createTicketInboundRepository(db);
  const poll = () => {
    active = ingestTicketMailbox({
      port: createTicketImapPort(config),
      repository,
      organizationId,
      key: config.key,
      domain: config.domain,
      authservId: config.authservId,
    })
      .catch(() => {
        console.warn('Ticket mailbox poll failed; will retry');
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(poll, config.pollIntervalMs);
      });
  };
  poll();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await active;
    },
  };
}
