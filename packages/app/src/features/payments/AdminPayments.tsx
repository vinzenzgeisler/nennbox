import { useState } from 'react';
import {
  BottomSheet,
  FilterChips,
  SheetOptions,
  TabList,
  useCompactTouch,
} from '@nennbox/ui';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { NoEventSelected } from '../remote/RemoteNotice.js';
import { PaymentsJournal } from './PaymentsJournal.js';
import { PaymentsOverview } from './PaymentsOverview.js';
import { PaymentsTiming } from './PaymentsTiming.js';
import { PaymentsReceivables } from './PaymentsReceivables.js';
import { PaymentsRefunds } from './PaymentsRefunds.js';
import './payments.css';

export type PaymentsSection =
  'overview' | 'receivables' | 'journal' | 'refunds' | 'timing';
const sections: Array<{ id: PaymentsSection; label: string }> = [
  { id: 'overview', label: 'Überblick' },
  { id: 'receivables', label: 'Offene Posten' },
  { id: 'journal', label: 'Buchungen' },
  { id: 'refunds', label: 'Erstattungen' },
];
const timingTab = { id: 'timing' as const, label: 'Fristen und Erinnerungen' };

/**
 * Zahlungen (#285): the treasurer's own area. Statement matching (#287) and the cash desk (#288)
 * get their tabs here once they exist and the matching payment method is active.
 */
export function AdminPayments({ eventId }: { eventId: string }) {
  const [section, setSection] = useState<PaymentsSection>('overview');
  const compact = useCompactTouch();
  const [chooser, setChooser] = useState(false);
  const canConfigure = useSessionPermission('event:write');
  const [filter, setFilter] = useState<'overdue' | undefined>();
  if (!eventId) return <NoEventSelected appDesign />;
  const tabs = canConfigure ? [...sections, timingTab] : sections;
  const choose = (id: string) => {
    setFilter(undefined);
    setSection(id as PaymentsSection);
  };
  return (
    <div className="nb-pay-nav">
      {compact ? (
        <>
          <FilterChips
            label="Bereich der Zahlungen"
            chips={[
              {
                id: 'section',
                label: `Bereich: ${tabs.find((tab) => tab.id === section)?.label ?? ''}`,
                haspopup: true,
                onPress: () => setChooser(true),
              },
            ]}
          />
          <BottomSheet
            open={chooser}
            title="Bereich der Zahlungen"
            closeLabel="Schließen"
            onClose={() => setChooser(false)}
          >
            <SheetOptions
              label="Bereiche der Zahlungen"
              value={section}
              options={tabs.map((tab) => ({ key: tab.id, label: tab.label }))}
              onChoose={(id) => {
                choose(id);
                setChooser(false);
              }}
            />
          </BottomSheet>
        </>
      ) : (
        <TabList
          label="Bereiche der Zahlungen"
          tabs={tabs}
          selected={section}
          onChange={choose}
        />
      )}
      <div
        {...(compact
          ? {}
          : {
              role: 'tabpanel',
              id: `${section}-panel`,
              'aria-labelledby': `${section}-tab`,
            })}
        key={`${eventId}:${section}:${filter ?? ''}`}
      >
        {section === 'overview' && (
          <PaymentsOverview
            eventId={eventId}
            onOpen={(next, nextFilter) => {
              setFilter(nextFilter);
              setSection(next);
            }}
          />
        )}
        {section === 'receivables' && (
          <PaymentsReceivables eventId={eventId} initialFilter={filter} />
        )}
        {section === 'journal' && <PaymentsJournal eventId={eventId} />}
        {section === 'refunds' && <PaymentsRefunds eventId={eventId} />}
        {section === 'timing' && canConfigure && (
          <PaymentsTiming eventId={eventId} />
        )}
      </div>
    </div>
  );
}
