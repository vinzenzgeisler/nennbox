import { relativeEntryTime } from '../entries/detail/relativeEntryTime.js';
import {
  AppButton,
  AppEmptyState,
  Skeleton,
  AppTable,
  AppStatusPill,
  AppSection,
  AppActions,
  AppNotice,
  useCompactTouch,
} from '@nennbox/ui';
import type { MessageCampaignRecord } from '@nennbox/contracts';
import { MobileOutbox, campaignStatusLabel } from './MobileOutbox.js';
import { messagesApi } from './messagesApi.js';
import { useState } from 'react';

export function MessageOutbox({
  campaigns,
  onChanged,
  loading = false,
  loadError = '',
}: {
  loading?: boolean;
  loadError?: string;
  campaigns: MessageCampaignRecord[];
  onChanged: () => void;
}) {
  const compact = useCompactTouch();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const retry = (id: string) => {
    setBusy(id);
    setError('');
    void messagesApi
      .retry(id)
      .then(onChanged)
      .catch(() =>
        setError(
          'Erneutes Senden fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.',
        ),
      )
      .finally(() => setBusy(''));
  };
  return (
    <AppSection title="Postausgang">
      {!compact && (
        <AppActions>
          <AppButton tone="secondary" onClick={onChanged}>
            Postausgang aktualisieren
          </AppButton>
        </AppActions>
      )}
      {error && <AppNotice tone="error">{error}</AppNotice>}
      {loading && <Skeleton label="Postausgang wird geladen …" />}
      {loadError && (
        <AppNotice tone="error">
          {loadError}
          <AppButton onClick={onChanged}>Erneut versuchen</AppButton>
        </AppNotice>
      )}
      {!loading &&
        campaigns.length > 0 &&
        (compact ? (
          <MobileOutbox
            campaigns={campaigns}
            busy={Boolean(busy)}
            onRetry={retry}
          />
        ) : (
          <AppTable
            headers={['Betreff', 'Status', 'Empfänger', 'Erstellt', 'Aktion']}
          >
            {campaigns.map((campaign) => (
              <tr key={campaign.id}>
                <td>{campaign.subject}</td>
                <td>
                  <AppStatusPill
                    status={
                      campaign.status === 'sent'
                        ? 'zu'
                        : campaign.status === 'failed'
                          ? 'neg'
                          : 'vor'
                    }
                  >
                    {campaignStatusLabel[campaign.status]}
                  </AppStatusPill>
                </td>
                <td>
                  {campaign.sent}/{campaign.total}
                  {campaign.failed
                    ? ` · ${campaign.failed} fehlgeschlagen`
                    : ''}
                </td>
                <td>
                  <time dateTime={campaign.createdAt}>
                    {relativeEntryTime(campaign.createdAt)}
                  </time>
                </td>
                <td>
                  {campaign.status === 'failed' && (
                    <AppButton
                      tone="secondary"
                      disabled={Boolean(busy)}
                      onClick={() => retry(campaign.id)}
                    >
                      Fehlgeschlagene erneut senden
                    </AppButton>
                  )}
                </td>
              </tr>
            ))}
          </AppTable>
        ))}
      {!loading && !loadError && !campaigns.length && (
        <AppEmptyState
          title="Noch keine Nachrichten versendet."
          description="Verfasse oben eine Nachricht und wähle die Empfänger aus."
        />
      )}
    </AppSection>
  );
}
