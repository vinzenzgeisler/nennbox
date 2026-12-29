import { activeLegalTexts } from './legal-texts.js';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  defaultPrintDocumentSettings,
  legacyWaiverMode,
  isWaiverMode,
  printFieldKeys,
  printStationKeys,
  type PrintDocumentRepository,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entries, people, vehicles } from './schema/entries.js';
import { eventClasses, events } from './schema/organization.js';
import { entryPassengers } from './schema/passengers.js';
import { eventPrintSettings } from './schema/print-documents.js';
import { markWaiverReceipt } from './waiver-receipt.js';
import { entryExportPredicates } from './entry-export-predicates.js';

export function createPrintDocumentRepository(
  db: Database,
): PrintDocumentRepository {
  const findEvent = async (organizationId: string, eventId: string) => {
    const [event] = await db
      .select({ id: events.id, waiverMode: events.waiverMode })
      .from(events)
      .where(
        and(eq(events.organizationId, organizationId), eq(events.id, eventId)),
      );
    return event ?? null;
  };
  const ownsEvent = async (organizationId: string, eventId: string) =>
    Boolean(await findEvent(organizationId, eventId));
  return {
    getSettings: async (ctx, eventId) => {
      const event = await findEvent(ctx.organizationId, eventId);
      if (!event) return null;
      const waiverMode = isWaiverMode(event.waiverMode)
        ? event.waiverMode
        : legacyWaiverMode;
      const [row] = await db
        .select()
        .from(eventPrintSettings)
        .where(
          and(
            eq(eventPrintSettings.organizationId, ctx.organizationId),
            eq(eventPrintSettings.eventId, eventId),
          ),
        );
      if (row)
        return {
          waiverText: row.waiverText,
          stations: row.stations,
          fields: row.fields,
          waiverMode,
        };
      const waiver = (await activeLegalTexts(db, ctx.organizationId)).find(
        (text) => text.kind === 'waiver',
      );
      return {
        ...defaultPrintDocumentSettings(),
        ...(waiver ? { waiverText: waiver.text } : {}),
        waiverMode,
      };
    },
    saveSettings: async (ctx, eventId, settings) => {
      if (!(await ownsEvent(ctx.organizationId, eventId))) return false;
      if (
        !settings.waiverText.trim() ||
        !settings.stations.length ||
        !settings.fields.length ||
        settings.stations.some(
          (key) => !(printStationKeys as readonly string[]).includes(key),
        ) ||
        settings.fields.some(
          (key) => !(printFieldKeys as readonly string[]).includes(key),
        ) ||
        new Set(settings.stations).size !== settings.stations.length ||
        new Set(settings.fields).size !== settings.fields.length
      )
        throw new Error('Invalid print settings');
      const { waiverMode, ...printSettings } = settings;
      if (waiverMode !== undefined && !isWaiverMode(waiverMode))
        throw new Error('Invalid print settings');
      if (waiverMode !== undefined)
        await db
          .update(events)
          .set({ waiverMode })
          .where(
            and(
              eq(events.organizationId, ctx.organizationId),
              eq(events.id, eventId),
            ),
          );
      await db
        .insert(eventPrintSettings)
        .values({
          organizationId: ctx.organizationId,
          eventId,
          ...printSettings,
        })
        .onConflictDoUpdate({
          target: [
            eventPrintSettings.organizationId,
            eventPrintSettings.eventId,
          ],
          set: {
            waiverText: settings.waiverText,
            stations: settings.stations,
            fields: settings.fields,
          },
        });
      return true;
    },
    listEntries: async (ctx, eventId, filters) => {
      const rows = await db
        .select({
          entryId: entries.id,
          driverName: sql<string>`${people.firstName} || ' ' || ${people.lastName}`,
          codriverName: sql<
            string | null
          >`${entryPassengers.firstName} || ' ' || ${entryPassengers.lastName}`,
          driverBirthDate: people.dateOfBirth,
          codriverBirthDate: entryPassengers.dateOfBirth,
          vehicle: sql<string>`${vehicles.make} || ' ' || ${vehicles.model}`,
          className: eventClasses.name,
          startNumber: entries.assignedStartNumber,
          orgaCode: entries.orgaCode,
        })
        .from(entries)
        .innerJoin(
          people,
          and(
            eq(people.organizationId, entries.organizationId),
            eq(people.id, entries.driverPersonId),
          ),
        )
        .innerJoin(
          vehicles,
          and(
            eq(vehicles.organizationId, entries.organizationId),
            eq(vehicles.id, entries.vehicleId),
          ),
        )
        .innerJoin(
          eventClasses,
          and(
            eq(eventClasses.organizationId, entries.organizationId),
            eq(eventClasses.eventId, entries.eventId),
            eq(eventClasses.id, entries.classId),
          ),
        )
        .leftJoin(
          entryPassengers,
          and(
            eq(entryPassengers.organizationId, entries.organizationId),
            eq(entryPassengers.eventId, entries.eventId),
            eq(entryPassengers.entryId, entries.id),
          ),
        )
        .where(and(...entryExportPredicates(ctx, eventId, filters)))
        .orderBy(asc(entries.assignedStartNumber), asc(entries.id));
      return rows;
    },
    markWaiver: (ctx, eventId, entryId, received) =>
      markWaiverReceipt(db, ctx, eventId, entryId, received),
  };
}
