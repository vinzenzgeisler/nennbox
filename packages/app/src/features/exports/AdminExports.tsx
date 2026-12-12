import { useCallback, useEffect, useRef, useState } from 'react';
import { AppNotice, AppView, useCompactTouch } from '@nennbox/ui';
import type { ExportJob } from '@nennbox/contracts';
import {
  LoadingNotice,
  NoEventSelected,
  RemoteError,
} from '../remote/RemoteNotice.js';
import { errorKindOf } from '../remote/apiRequest.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { MobileDocuments } from './MobileDocuments.js';
import { ExportForm } from './ExportForm.js';
import { ExportHistory } from './ExportHistory.js';
import { exportsApi } from './exportsApi.js';
import {
  exportQuery,
  retryExportQuery,
  initialDraft,
  type ExportDraft,
} from './exportModel.js';
import { useExportJobs } from './useExportJobs.js';

export function AdminExports({ eventId }: { eventId: string }) {
  const compact = useCompactTouch();
  return eventId ? (
    <ExportsForEvent key={eventId} eventId={eventId} />
  ) : compact ? (
    <MobileDocuments form={null} history={null}>
      <NoEventSelected appDesign />
    </MobileDocuments>
  ) : (
    <NoEventSelected appDesign />
  );
}

function ExportsForEvent({ eventId }: { eventId: string }) {
  const compact = useCompactTouch();
  const [draft, setDraft] = useState<ExportDraft>(initialDraft);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef<AbortController | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
      downloadController.current?.abort();
    },
    [],
  );
  const loadOptions = useCallback(
    async (signal: AbortSignal) => {
      const [classes, statuses] = await Promise.all([
        exportsApi.classes(eventId, signal),
        exportsApi.statuses(eventId, signal),
      ]);
      return {
        classes: classes.map((item) => ({ key: item.id, label: item.name })),
        statuses,
      };
    },
    [eventId],
  );
  const options = useRemoteResource(loadOptions);
  const jobs = useExportJobs(eventId);
  const classNames = new Map(
    options.state.status === 'ready'
      ? options.state.data.classes.map((item) => [item.key, item.label])
      : [],
  );
  const statusNames = new Map(
    options.state.status === 'ready'
      ? options.state.data.statuses.map((item) => [item.key, item.label])
      : [],
  );

  async function create(query = exportQuery(draft)) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await exportsApi.create(
        eventId,
        query,
        crypto.randomUUID(),
        request.signal,
      );
      if (!request.signal.aborted) {
        setNotice('Der CSV-Export wurde gestartet. Er erscheint in der Liste.');
        jobs.reload();
      }
    } catch (cause: unknown) {
      if (!request.signal.aborted)
        setError(
          `Export konnte nicht gestartet werden (${errorKindOf(cause)}). Versuche es erneut.`,
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function download(job: ExportJob, path: string) {
    downloadController.current?.abort();
    const request = new AbortController();
    downloadController.current = request;
    setDownloading(job.jobId);
    setError('');
    try {
      await exportsApi.download(
        path,
        `nennungen-${eventId}.csv`,
        request.signal,
      );
    } catch {
      if (!request.signal.aborted) {
        setError(
          'Die CSV-Datei konnte nicht heruntergeladen werden. Versuche es erneut.',
        );
        jobs.reload();
      }
    } finally {
      if (!request.signal.aborted) setDownloading(null);
    }
  }
  const form =
    options.state.status === 'loading' ? (
      <LoadingNotice subject="Die Exportauswahl" />
    ) : options.state.status === 'error' ? (
      <RemoteError
        appDesign
        subject="Die Exportauswahl"
        kind={options.state.kind}
        onRetry={options.reload}
      />
    ) : (
      <ExportForm
        draft={draft}
        onChange={setDraft}
        classes={options.state.data.classes}
        statuses={options.state.data.statuses}
        busy={busy}
        onSubmit={() => void create()}
      />
    );
  const history =
    jobs.state.status === 'loading' ? (
      <LoadingNotice subject="Die Exportliste" />
    ) : jobs.state.status === 'error' ? (
      <RemoteError
        appDesign
        subject="Die Exportliste"
        kind={jobs.state.kind}
        onRetry={jobs.reload}
      />
    ) : (
      <ExportHistory
        jobs={jobs.state.data}
        classes={classNames}
        statuses={statusNames}
        downloading={downloading}
        retrying={busy}
        onRetry={(job) => void create(retryExportQuery(job))}
        onDownload={(job, path) => void download(job, path)}
      />
    );
  const notices = (
    <>
      {error && <AppNotice tone="error">{error}</AppNotice>}
      {notice && <AppNotice tone="success">{notice}</AppNotice>}
    </>
  );
  return compact ? (
    <MobileDocuments form={form} history={history}>
      {notices}
    </MobileDocuments>
  ) : (
    <AppView>
      {form}
      {notices}
      {history}
    </AppView>
  );
}
