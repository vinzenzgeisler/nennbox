import type { MessageSeed } from '../../messages/messageSeed.js';
import type { UploadLine } from './documentLines.js';

/** Prepared request for a missing or rejected document; the admin still reviews and sends it. */
export function requestMessageSeed(
  entryId: string,
  line: Pick<UploadLine, 'label' | 'document'>,
): MessageSeed {
  const reason = line.document?.rejectionReason;
  return {
    entryId,
    subject: `Bitte reiche ${line.label} nach`,
    body: [
      'Hallo {{firstName}},',
      '',
      reason
        ? `die Unterlage „${line.label}“ konnten wir leider nicht akzeptieren: ${reason}`
        : `für deine Nennung fehlt noch die Unterlage „${line.label}“.`,
      'Bitte reiche sie nach, damit wir deine Nennung vollständig bearbeiten können.',
    ].join('\n'),
  };
}

/** One request for every missing or rejected document at once (the phone's main action). */
export function requestAllMessageSeed(
  entryId: string,
  lines: readonly Pick<UploadLine, 'label' | 'document'>[],
): MessageSeed {
  if (lines.length === 1) return requestMessageSeed(entryId, lines[0]!);
  return {
    entryId,
    subject: 'Bitte reiche deine Unterlagen nach',
    body: [
      'Hallo {{firstName}},',
      '',
      'für deine Nennung fehlen noch diese Unterlagen:',
      ...lines.map((line) => `- ${line.label}`),
      'Bitte reiche sie nach, damit wir deine Nennung vollständig bearbeiten können.',
    ].join('\n'),
  };
}
