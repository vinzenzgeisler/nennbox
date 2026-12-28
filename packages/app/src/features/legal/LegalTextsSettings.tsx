import { useEffect, useState } from 'react';
import {
  AppView,
  AppValueRow,
  AppActions,
  AppButton,
  AppGrid,
  AppNotice,
  AppSection,
  AppTextarea,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import {
  legalTitles,
  type LegalDocument,
  type LegalTextsResponse,
} from './legalTexts.js';

function LegalEditor({ document }: { document: LegalDocument }) {
  const canEdit = useSessionPermission('organization:update');
  const [adopted, setAdopted] = useState(document.adopted);
  const [text, setText] = useState(
    document.adopted?.text ?? document.suggestedText,
  );
  const [version, setVersion] = useState(
    document.adopted?.templateVersion ?? document.templateVersion,
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'error' | null>(null);
  const [compared, setCompared] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(
    document.updateAvailable,
  );
  async function save() {
    if (!canEdit || busy || !text.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await adminFetch(`/admin/legal-texts/${document.kind}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ templateVersion: version, text }),
      });
      if (!response.ok) throw new Error('save');
      // Reload the authoritative adopted snapshot, independent of the PUT response shape.
      const latest = await adminFetch('/admin/legal-texts');
      if (!latest.ok) throw new Error('reload');
      const payload = (await latest.json()) as LegalTextsResponse;
      const savedDocument = payload.documents.find(
        (item) => item.kind === document.kind,
      );
      const saved = savedDocument?.adopted;
      if (!saved) throw new Error('missing snapshot');
      setAdopted(saved);
      setUpdateAvailable(savedDocument?.updateAvailable ?? false);
      setText(saved.text);
      setVersion(saved.templateVersion);
      setNotice('saved');
    } catch {
      setNotice('error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id={`legal-texts-${document.kind}`} className="nb-app-stack">
      <AppSection
        appearance="card"
        title={legalTitles[document.kind]}
        description={`Aktuelle Vorlage: ${document.templateVersion}`}
      >
        <p>
          {adopted
            ? `Übernommen: ${adopted.templateVersion} · ${new Date(adopted.createdAt).toLocaleDateString('de-DE')}`
            : 'Noch kein vereinseigener Text übernommen. Prüfe den Vorschlag und übernimm ihn ausdrücklich.'}
        </p>
        {adopted && updateAvailable && (
          <AppNotice>
            Eine neue Vorlage ist verfügbar. Dein übernommener Text bleibt
            unverändert, bis du eine Änderung ausdrücklich speicherst.
          </AppNotice>
        )}
        {!canEdit && (
          <AppNotice>
            Nur Administratoren können Rechtstexte übernehmen.
          </AppNotice>
        )}
        <AppTextarea
          label={`${legalTitles[document.kind]} bearbeiten`}
          rows={12}
          value={text}
          disabled={!canEdit || busy}
          onChange={(event) => {
            setText(event.target.value);
            setNotice(null);
          }}
        />
        <AppValueRow label="Basisversion des Entwurfs">{version}</AppValueRow>
        <AppActions>
          <AppButton onClick={() => setCompared(!compared)}>
            {compared ? 'Vergleich schließen' : 'Vorlagenvergleich anzeigen'}
          </AppButton>
          {canEdit && (
            <AppButton
              disabled={busy}
              onClick={() => {
                setText(document.suggestedText);
                setVersion(document.templateVersion);
                setNotice(null);
              }}
            >
              Aktuelle Vorlage in den Entwurf laden
            </AppButton>
          )}
        </AppActions>
        {compared && (
          <AppSection
            title="Vorlagenvergleich"
            description="Übernommener Stand und aktueller Vorschlag zum Prüfen vor der Übernahme."
          >
            <AppGrid columns="two">
              <AppTextarea
                label="Bisher übernommener Text"
                rows={12}
                readOnly
                value={adopted?.text ?? ''}
              />
              <AppTextarea
                label="Aktueller Vorschlag"
                rows={12}
                readOnly
                value={document.suggestedText}
              />
            </AppGrid>
          </AppSection>
        )}
        {canEdit && (
          <AppActions>
            <AppButton
              tone="primary"
              disabled={busy || !text.trim()}
              onClick={() => void save()}
            >
              {busy
                ? 'Wird gespeichert …'
                : `${legalTitles[document.kind]} ausdrücklich übernehmen`}
            </AppButton>
          </AppActions>
        )}
        {notice === 'saved' && <p role="status">Rechtstext übernommen.</p>}
        {notice === 'error' && (
          <AppNotice tone="error">
            Speichern oder Bestätigen fehlgeschlagen. Bitte die Ansicht neu
            laden und den übernommenen Stand prüfen.
          </AppNotice>
        )}
        {adopted && (
          <a href={`/legal/${document.kind}`} target="_blank" rel="noreferrer">
            Veröffentlichten Text ansehen
          </a>
        )}
      </AppSection>
    </section>
  );
}

export function LegalTextsSettings() {
  const [data, setData] = useState<LegalTextsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void adminFetch('/admin/legal-texts')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const payload = (await response.json()) as LegalTextsResponse;
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (data && window.location.hash.startsWith('#legal-texts-'))
      document
        .getElementById(window.location.hash.slice(1))
        ?.scrollIntoView?.();
  }, [data]);
  return (
    <AppView>
      <AppSection
        title="Rechtstexte"
        description="Vorlage, keine Rechtsberatung"
      >
        <p>
          Prüfe und passe die Vorschläge an euren Verein und die tatsächliche
          Nutzung an. Updates ersetzen niemals automatisch einen übernommenen
          Text.
        </p>
        {data && (
          <nav aria-label="Rechtstexte auswählen" className="nb-app-inline">
            {data.documents.map((item) => (
              <a key={item.kind} href={`#legal-texts-${item.kind}`}>
                {legalTitles[item.kind]}
              </a>
            ))}
          </nav>
        )}
        {data && (
          <AppSection appearance="card" title="Grundlagen der Vorlagen">
            <AppValueRow label="SMTP-Anbieter">
              {data.context.smtpProvider || 'Nicht angegeben'}
            </AppValueRow>
            <AppValueRow label="Hosting-Betreiber">
              {data.context.hostingOperator || 'Nicht angegeben'}
            </AppValueRow>
            <AppValueRow label="Aufbewahrung von Teilnehmerdaten">
              {data.context.participantRetentionMonths} Monate
            </AppValueRow>
          </AppSection>
        )}
      </AppSection>
      {failed ? (
        <AppNotice tone="error">
          Rechtstexte konnten nicht geladen werden.
        </AppNotice>
      ) : !data ? (
        <p role="status">Rechtstexte werden geladen …</p>
      ) : (
        data.documents.map((document) => (
          <LegalEditor key={document.kind} document={document} />
        ))
      )}
    </AppView>
  );
}
