import type {
  EntryDocument,
  EntryDocumentType,
  EntryDocumentStatus,
} from '@nennbox/core';
import type {
  entryDocuments,
  eventEntryDocumentTypes,
} from './schema/documents.js';
const statusOf = (value: string): EntryDocumentStatus => {
  if (value === 'uploaded' || value === 'reviewed' || value === 'rejected')
    return value;
  throw new Error('Invalid persisted entry document status');
};
export const mapDocument = (
  row: typeof entryDocuments.$inferSelect,
): EntryDocument => ({
  id: row.id,
  organizationId: row.organizationId,
  eventId: row.eventId,
  entryId: row.entryId,
  typeKey: row.typeKey,
  objectId: row.objectId,
  fileName: row.fileName,
  contentType: row.contentType,
  size: row.size,
  sha256: row.sha256,
  status: statusOf(row.status),
  uploadedAt: row.uploadedAt.toISOString(),
  uploadedBy: row.uploadedBy,
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
  reviewedBy: row.reviewedBy,
  rejectionReason: row.rejectionReason,
});
export const mapType = (
  row: typeof eventEntryDocumentTypes.$inferSelect,
  configured: boolean,
): EntryDocumentType => ({
  key: row.key,
  eventId: row.eventId,
  name: row.name,
  required: row.required,
  hint: row.hint,
  ...(configured ? { enabled: row.enabled } : {}),
});
