import type { Workflow } from './AdminWorkflow.js';
export const defaultWorkflow: Workflow = {
  version: 1,
  statuses: [
    {
      key: 'pending',
      labels: { de: 'Ausstehend', en: 'Pending' },
      color: '#64748b',
      category: 'pending',
    },
    {
      key: 'waitlisted',
      labels: { de: 'Warteliste', en: 'Waitlisted' },
      color: '#a16207',
      category: 'waitlisted',
    },
    {
      key: 'accepted',
      labels: { de: 'Zugelassen', en: 'Accepted' },
      color: '#15803d',
      category: 'accepted',
    },
    {
      key: 'rejected',
      labels: { de: 'Abgelehnt', en: 'Rejected' },
      color: '#b91c1c',
      category: 'rejected',
    },
    {
      key: 'withdrawn',
      labels: { de: 'Zurückgezogen', en: 'Withdrawn' },
      color: '#475569',
      category: 'withdrawn',
    },
  ],
  transitions: [
    ...['accepted', 'rejected', 'waitlisted', 'withdrawn'].map((to) => ({
      from: 'pending',
      to,
      reasonRequired: false,
    })),
    ...['accepted', 'rejected', 'waitlisted'].map((from) => ({
      from,
      to: 'withdrawn',
      reasonRequired: false,
    })),
    { from: 'waitlisted', to: 'accepted', reasonRequired: false },
    { from: 'waitlisted', to: 'rejected', reasonRequired: false },
  ],
};
