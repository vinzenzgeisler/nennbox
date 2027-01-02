import { registrationLegalTerms } from './legal-texts.js';
import { withoutAuthorTranslations } from './event-record.js';
import type { RequestContext } from '@nennbox/core';
import { organizations, events, eventClasses } from './schema/organization.js';
import { eq, and } from 'drizzle-orm';
import { eventClassPricingRules } from './schema/billing.js';
import { startNumberRanges } from './schema/start-numbers.js';
import type { PublicRegistrationDependencies } from './registration-public-types.js';

export function createRegistrationFormMethods(
  dependencies: PublicRegistrationDependencies,
) {
  const { db } = dependencies;
  const loadForm = async (
    ctx: RequestContext,
    eventSlug: string,
    preview = false,
  ) => {
    const [event] = await db
      .select()
      .from(events)
      .where(
        and(
          eq(events.organizationId, ctx.organizationId),
          eq(events.slug, eventSlug),
          ...(preview ? [] : [eq(events.status, 'open')]),
        ),
      )
      .limit(1);
    if (
      !event ||
      (!preview &&
        ((event.registrationOpensAt &&
          event.registrationOpensAt > new Date()) ||
          (event.registrationClosesAt &&
            event.registrationClosesAt <= new Date())))
    )
      return null;
    const classRows = await db
      .select()
      .from(eventClasses)
      .where(
        and(
          eq(eventClasses.organizationId, ctx.organizationId),
          eq(eventClasses.eventId, event.id),
          ...(preview ? [] : [eq(eventClasses.closed, false)]),
        ),
      )
      .orderBy(eventClasses.sortOrder);
    const numberRanges = await db
      .select()
      .from(startNumberRanges)
      .where(
        and(
          eq(startNumberRanges.organizationId, ctx.organizationId),
          eq(startNumberRanges.eventId, event.id),
        ),
      );
    const defaultNumberMode =
      numberRanges.find((range) => range.classId === null)?.assignmentMode ??
      'driver_choice';
    const startNumberModes = Object.fromEntries(
      classRows.map((eventClass) => [
        eventClass.id,
        numberRanges.find((range) => range.classId === eventClass.id)
          ?.assignmentMode ?? defaultNumberMode,
      ]),
    );
    const pricingRows = await db
      .select()
      .from(eventClassPricingRules)
      .where(
        and(
          eq(eventClassPricingRules.organizationId, ctx.organizationId),
          eq(eventClassPricingRules.eventId, event.id),
        ),
      );
    const [organization] = await db
      .select({
        name: organizations.name,
        contactEmail: organizations.contactEmail,
        registrationSettings: organizations.registrationSettings,
        registrationFormConfig: organizations.registrationFormConfig,
        currency: organizations.currency,
      })
      .from(organizations)
      .where(eq(organizations.id, ctx.organizationId))
      .limit(1);
    const organizationConfig = organization?.registrationFormConfig as
      Record<string, unknown> | null | undefined;
    const eventConfig = event.registrationFormConfig as Record<
      string,
      unknown
    > | null;
    const mergeSection = (key: string) => ({
      ...((organizationConfig?.[key] as Record<string, unknown> | undefined) ??
        {}),
      ...((eventConfig?.[key] as Record<string, unknown> | undefined) ?? {}),
    });
    const registrationFormConfig =
      organizationConfig && eventConfig
        ? {
            ...organizationConfig,
            ...eventConfig,
            branding: mergeSection('branding'),
            fields: mergeSection('fields'),
            features: mergeSection('features'),
          }
        : (eventConfig ?? organizationConfig ?? null);
    return {
      organization: {
        name: organization?.name ?? '',
        contactEmail: organization?.contactEmail ?? null,
      },
      event: {
        id: event.id,
        slug: event.slug,
        name: event.name,
        languages: event.languages,
        organizerName: event.organizerName,
        organizerAddress: event.organizerAddress,
        arrivalNotes: event.arrivalNotes,
        paddockNotes: event.paddockNotes,
        startsOn: event.startsOn,
        registrationClosesAt: event.registrationClosesAt?.toISOString() ?? null,
      },
      classes: classRows.map(withoutAuthorTranslations),
      startNumberModes,
      currency: organization?.currency ?? 'EUR',
      onlinePaymentAvailable: false,
      pricing: pricingRows.map((rule) => ({
        classId: rule.classId,
        baseCents: rule.baseCents,
        additionalEntryAdjustmentCents: rule.additionalEntryAdjustmentCents,
        earlyBirdDeadline: rule.earlyBirdDeadline?.toISOString() ?? null,
        earlyBirdDiscountCents: rule.earlyBirdDiscountCents,
      })),
      consents: await registrationLegalTerms(
        db,
        ctx.organizationId,
        event.consentTerms,
      ),
      registrationSettings: organization?.registrationSettings ?? {
        sharedContactEmail: 'allowed',
        minimumAge: null,
        guardianRequiredBelowAge: 18,
        maximumClassesPerGroup: 8,
      },
      registrationFormConfig,
    };
  };
  return {
    getForm: (ctx: RequestContext, slug: string) => loadForm(ctx, slug),
    getPreviewForm: (ctx: RequestContext, slug: string) => {
      if (!ctx.permissions.has('event:read')) throw new Error('Forbidden');
      return loadForm(ctx, slug, true);
    },
  };
}
