import { useState } from 'react';
import { TabList } from '@nennbox/ui';
import { NoEventSelected } from '../remote/RemoteNotice.js';
import { PaymentsJournal } from './PaymentsJournal.js';
import { PaymentsOverview } from './PaymentsOverview.js';
import { PaymentsReceivables } from './PaymentsReceivables.js';
import { PaymentsRefunds } from './PaymentsRefunds.js';
import './payments.css';

export type PaymentsSection =
  'overview' | 'receivables' | 'journal' | 'refunds';
const sections: Array<{ id: PaymentsSection; label: string }> = [
  { id: 'overview', label: 'Überblick' },
  { id: 'receivables', label: 'Offene Posten' },
  { id: 'journal', label: 'Buchungen' },
  { id: 'refunds', label: 'Erstattungen' },
];

/**
 * Zahlungen (#285): the treasurer's own area. Statement matching (#287) and the cash desk (#288)
 * get their tabs here once they exist and the matching payment method is active.
 */
export function AdminPayments({ eventId }: { eventId: string }) {
  const [section, setSection] = useState<PaymentsSection>('overview');
  const [filter, setFilter] = useState<'overdue' | undefined>();
  if (!eventId) return <NoEventSelected appDesign />;
  return (
    <div className="nb-pay-nav">
      <TabList
        label="Bereiche der Zahlungen"
        tabs={sections}
        selected={section}
        onChange={(id) => {
          setFilter(undefined);
          setSection(id as PaymentsSection);
        }}
      />
      <div
        role="tabpanel"
        id={`${section}-panel`}
        aria-labelledby={`${section}-tab`}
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
      </div>
    </div>
  );
}
