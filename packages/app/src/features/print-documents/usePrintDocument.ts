import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ExportQueuedSchema } from '@nennbox/contracts';
import { request, type EntryQuery } from '../entries/AdminEntriesModel.js';
import { exportsApi } from '../exports/exportsApi.js';
import { safeDownloadPath } from '../exports/exportModel.js';
import { printRequest, printPath, type PrintKind } from './printApi.js';

const StatusSchema = z.object({
  status: z.string(),
  error: z.string().nullable().optional(),
  downloadUrl: z.string().nullable().optional(),
});
type Job = {
  id: string;
  kind: PrintKind;
  state: string;
  path: string | null;
  requestKey: string;
};
export function usePrintDocument(eventId: string) {
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scope = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const attempt = useRef<{ requestKey: string; key: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, [eventId]);
  const running = job?.state === 'running' || job?.state === 'queued';
  useEffect(() => {
    if (!job || !running || !scope.current) return;
    const signal = scope.current.signal;
    const timer = window.setTimeout(async () => {
      try {
        const response = await request(
          `/admin/artifact-jobs/${encodeURIComponent(job.id)}/status`,
          { signal },
        );
        if (!response.ok) throw new Error();
        const status = StatusSchema.parse(await response.json());
        if (signal.aborted) return;
        setJob({
          ...job,
          state: status.status,
          path: safeDownloadPath(
            status.downloadUrl ?? `/admin/artifact-jobs/${job.id}/download`,
          ),
        });
        if (status.status === 'failed')
          setError(
            status.error ||
              'Das PDF konnte nicht erstellt werden. Bitte erneut starten.',
          );
      } catch {
        if (!signal.aborted) {
          setError(
            'PDF-Status konnte nicht geladen werden. Bitte erneut prüfen.',
          );
          setJob({ ...job, state: 'unknown' });
        }
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [job, running]);
  async function create(
    kind: PrintKind,
    query?: EntryQuery,
    entryId?: string,
    selection?: readonly string[],
    acceptedOnly = false,
  ) {
    if (lock.current || running || !scope.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const signal = scope.current.signal;
    const { body, key: requestKey } = printRequest(
      eventId,
      kind,
      query,
      entryId,
      selection,
      acceptedOnly,
    );
    if (attempt.current?.requestKey !== requestKey)
      attempt.current = { requestKey, key: crypto.randomUUID() };
    try {
      const response = await request(`${printPath(eventId)}/print-documents`, {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.current.key },
        body,
        signal,
      });
      if (!response.ok) throw new Error();
      const result = ExportQueuedSchema.parse(await response.json());
      if (!signal.aborted) {
        attempt.current = null;
        setJob({
          id: result.jobId,
          kind,
          state: result.status,
          path: null,
          requestKey,
        });
      }
    } catch {
      if (!signal.aborted)
        setError('PDF konnte nicht gestartet werden. Bitte erneut versuchen.');
    } finally {
      lock.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  async function download(requestKey: string) {
    if (!job?.path || job.requestKey !== requestKey || busy || !scope.current)
      return;
    const signal = scope.current.signal;
    setBusy(true);
    setError('');
    try {
      await exportsApi.download(
        job.path,
        `${job.kind === 'waiver_pdf' ? 'haftverzicht' : 'stempelkarten'}-${job.id}.pdf`,
        signal,
      );
    } catch {
      if (!signal.aborted)
        setError(
          'PDF konnte nicht heruntergeladen werden. Bitte erneut versuchen.',
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return {
    job,
    busy: busy || running,
    error,
    create,
    download,
    retryStatus: () =>
      setJob((current) => current && { ...current, state: 'running' }),
  };
}
