import type { EntryResponse } from '@nennbox/contracts';
import { uploadLines } from '../documents/documentLines.js';

export function entryDetailTabs(
  entry: EntryResponse,
  compact: boolean,
  messages: number | undefined,
) {
  return [
    { key: 'overview', label: 'Übersicht' },
    {
      key: 'documents',
      label: 'Unterlagen',
      ...(!compact ? { count: uploadLines(entry).length } : {}),
    },
    {
      key: 'messages',
      label: 'Nachrichten',
      ...(!compact && messages !== undefined ? { count: messages } : {}),
    },
    { key: 'history', label: 'Verlauf' },
  ];
}
