import { useState } from 'react';
import {
  AppButton,
  AppStatusPill,
  AppValueRow,
  BottomSheet,
  MobileRow,
} from '@nennbox/ui';
import type { MessageCampaignRecord } from '@nennbox/contracts';
import { relativeEntryTime } from '../entries/detail/relativeEntryTime.js';

export const campaignStatusLabel = {
  planned: 'Geplant',
  sending: 'Wird gesendet',
  sent: 'Gesendet',
  failed: 'Fehlgeschlagen',
};
const tone = {
  planned: 'vor',
  sending: 'vor',
  sent: 'zu',
  failed: 'neg',
} as const;

/** Phone outbox: one row per campaign; a failed one can be sent again from its sheet. */
export function MobileOutbox({
  campaigns,
  busy,
  onRetry,
}: {
  campaigns: MessageCampaignRecord[];
  busy: boolean;
  onRetry: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const campaign = campaigns.find((item) => item.id === openId) ?? null;
  return (
    <>
      <ul
        className="nb-mrows nb-mgroup nb-mobile-outbox"
        aria-label="Postausgang"
      >
        {campaigns.map((item) => (
          <MobileRow
            key={item.id}
            title={item.subject}
            detail={
              <AppStatusPill status={tone[item.status]}>
                {campaignStatusLabel[item.status]}
              </AppStatusPill>
            }
            tone={tone[item.status]}
            value={`${item.sent}/${item.total}`}
            valueNote={relativeEntryTime(item.createdAt)}
            onOpen={() => setOpenId(item.id)}
          />
        ))}
      </ul>
      <BottomSheet
        open={campaign !== null}
        title={campaign?.subject ?? 'Nachricht'}
        closeLabel="Schließen"
        onClose={() => setOpenId(null)}
        footer={
          campaign?.status === 'failed' && (
            <AppButton
              tone="primary"
              disabled={busy}
              onClick={() => {
                onRetry(campaign.id);
                setOpenId(null);
              }}
            >
              Fehlgeschlagene erneut senden
            </AppButton>
          )
        }
      >
        {campaign && (
          <div className="nb-app-stack">
            <AppValueRow label="Status">
              {campaignStatusLabel[campaign.status]}
            </AppValueRow>
            <AppValueRow label="Gesendet">
              {campaign.sent} von {campaign.total}
            </AppValueRow>
            {campaign.failed > 0 && (
              <AppValueRow label="Fehlgeschlagen">
                {campaign.failed}
              </AppValueRow>
            )}
            <AppValueRow label="Erstellt">
              {relativeEntryTime(campaign.createdAt)}
            </AppValueRow>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
