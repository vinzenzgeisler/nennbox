import { createHash } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  legalTextKinds,
  legalTemplateVersion,
  renderLegalTemplate,
  type LegalTextKind,
  type RequestContext,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { uuidPattern } from './database.js';
import { organizations, events } from './schema/organization.js';
import { organizationLegalTexts } from './legal-text-schema.js';
import type { ConsentTerm } from './consent-terms.js';
import { mergePaymentSettings } from './payments/payment-settings.js';

type Executor = Database | TransactionDatabase;
export interface LegalTextRuntimeContext {
  smtpProvider?: string;
  hostingOperator?: string;
  stripeEnabled?: boolean;
  imapHost?: string;
  imapMailbox?: string;
  imapOrganizationId?: string;
}
const adoptedView = (row: typeof organizationLegalTexts.$inferSelect) => ({
  id: row.id,
  language: row.language,
  templateVersion: row.templateVersion,
  text: row.text,
  createdAt: row.createdAt.toISOString(),
});
export async function activeLegalTexts(db: Executor, organizationId: string, language: import('@nennbox/contracts').ParticipantLocale = 'de') {
  const rows = await db
    .select()
    .from(organizationLegalTexts)
    .where(and(eq(organizationLegalTexts.organizationId, organizationId), eq(organizationLegalTexts.language, language)))
    .orderBy(desc(organizationLegalTexts.sequence));
  return legalTextKinds.flatMap((kind) => {
    const row = rows.find((row) => row.kind === kind);
    return row ? [row] : [];
  });
}

/** Organization texts are additive: event-specific wording is never replaced or removed. */
export async function registrationLegalTerms(
  db: Executor,
  organizationId: string,
  eventTerms: readonly ConsentTerm[],
): Promise<ConsentTerm[]> {
  const adopted = (await Promise.all((['de', 'en', 'cs', 'pl'] as const).map((language) => activeLegalTexts(db, organizationId, language)))).flat();
  return [
    ...eventTerms,
    ...adopted
      .filter((row) =>
        ['privacy', 'terms', 'health', 'media'].includes(row.kind),
      )
      .map((row) => ({
          // Health must retain its semantic key for the health-data storage guard.
          key: row.kind === 'health' ? 'health' : `organization-${row.kind}`,
          version: `${row.templateVersion}:${row.sequence}`,
          language: row.language,
          text: row.text,
          hash: createHash('sha256').update(row.text).digest('hex'),
          required: row.kind === 'privacy' || row.kind === 'terms',
        })), 
  ];
}

export function createLegalTextRepository(
  db: Database,
  runtime: LegalTextRuntimeContext = {},
) {
  const list = async (
    ctx: RequestContext,
    eventId?: string,
    language: import('@nennbox/contracts').ParticipantLocale = 'de',
  ) => {
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, ctx.organizationId))
      .limit(1);
    if (!org) return null;
    if (eventId && !uuidPattern.test(eventId)) return null;
    const [event] = eventId
      ? await db
          .select()
          .from(events)
          .where(
            and(
              eq(events.organizationId, ctx.organizationId),
              eq(events.id, eventId),
            ),
          )
          .limit(1)
      : [];
    if (eventId && !event) return null;
    const context = {
      smtpProvider: runtime.smtpProvider ?? 'Nicht konfiguriert',
      hostingOperator:
        runtime.hostingOperator ?? 'Betreiber dieser Nennbox-Installation',
      participantRetentionMonths: org.participantRetentionMonths,
      ...(runtime.imapHost && runtime.imapOrganizationId === ctx.organizationId
        ? {
            imapHost: runtime.imapHost,
            imapMailbox: runtime.imapMailbox ?? 'INBOX',
          }
        : {}),
    };
    const adopted = await activeLegalTexts(db, ctx.organizationId, language);
    return {
      documents: legalTextKinds.map((kind) => {
        const row = adopted.find((row) => row.kind === kind);
        return {
          kind,
          templateVersion: legalTemplateVersion,
          suggestedText: renderLegalTemplate(kind, {
            name: org.name,
            language: language === 'en' ? 'en' : 'de',
            ...(org.address ? { address: org.address } : {}),
            ...(org.contactEmail ? { contactEmail: org.contactEmail } : {}),
            ...(org.imprintUrl ? { imprintUrl: org.imprintUrl } : {}),
            ...(org.privacyUrl ? { privacyUrl: org.privacyUrl } : {}),
            ...(event
              ? { eventName: event.name, eventDate: event.startsOn }
              : {}),
            ...context,
            stripeEnabled:
              Boolean(runtime.stripeEnabled) &&
              mergePaymentSettings(
                org.registrationFormConfig,
                event?.registrationFormConfig,
              ).onlineEnabled,
          }),
          adopted: row ? adoptedView(row) : null,
          updateAvailable: Boolean(
            row && row.templateVersion !== legalTemplateVersion,
          ),
        };
      }),
      context,
    };
  };
  return {
    list,
    adopt: async (
      ctx: RequestContext,
      kind: LegalTextKind,
      input: { templateVersion: string; text: string; language?: import('@nennbox/contracts').ParticipantLocale },
    ) => {
      if (!ctx.permissions.has('organization:update'))
        throw new Error('Forbidden');
      const previous = (await activeLegalTexts(db, ctx.organizationId, input.language ?? 'de')).find(
        (row) => row.kind === kind,
      );
      if (
        !legalTextKinds.includes(kind) ||
        (input.templateVersion !== legalTemplateVersion &&
          input.templateVersion !== previous?.templateVersion) ||
        !input.text.trim() ||
        /\{[^{}]+\}/.test(input.text) ||
        input.text.includes('{{') ||
        input.text.includes('}}')
      )
        throw new Error('Invalid legal text');
      const [row] = await db
        .insert(organizationLegalTexts)
        .values({
          organizationId: ctx.organizationId,
          kind,
          ...input,
          actor: ctx.subject
            ? `${ctx.subject.issuer}|${ctx.subject.subject}`
            : 'unknown',
        })
        .returning();
      return adoptedView(row!);
    },
  };
}
export type LegalTextRepository = ReturnType<typeof createLegalTextRepository>;
