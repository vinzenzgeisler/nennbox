module.exports = {
  forbidden: [
    ...['access', 'memory', 'notifications'].map((area) => ({
      name: `core-participants-${area}-only-existing-support`,
      severity: 'error',
      from: { path: `^packages/core/src/participants/${area}/` },
      to: {
        path: '^packages/core/src/',
        pathNot: `^packages/core/src/(participants/${area}/|context\\.ts$${area === 'notifications' ? '|workflow-model\\.ts$' : ''})`,
      },
    })),
    {
      name: 'postgres-participants-access-only-existing-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/participants/access/',
        pathNot: '(\\.test\\.ts$|-fixture\\.ts$)',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(participants/access/|participants/memory/participant-memory-event-erasure\\.ts$|participants/notifications/participant-notification-mail\\.ts$|database\\.ts$|guards/|schema/|entry-(change-context|change-requests|detail|status-category|workflow)\\.ts$|consent-terms\\.ts$|legal-texts\\.ts$|mail-(outbox|schema)\\.ts$|passenger-link\\.ts$|personal-link-token\\.ts$|payments/(payment-refund-intents|refund-transition)\\.ts$)',
      },
    },
    {
      name: 'postgres-participants-memory-only-existing-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/participants/memory/',
        pathNot: '(\\.test\\.ts$|-(fixture|context|sources)\\.ts$)',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(participants/memory/|database\\.ts$|schema/|legal-text-schema\\.ts$|mail-outbox\\.ts$|participant-memory-schema\\.ts$|transaction-retry\\.ts$)',
      },
    },
    {
      name: 'postgres-participants-notifications-only-existing-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/participants/notifications/',
        pathNot: '\\.test\\.ts$',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(participants/notifications/|participants/access/participant-access-token\\.ts$|database\\.ts$|mail-outbox\\.ts$|schema/)',
      },
    },
    {
      name: 'core-payments-only-context-and-pricing',
      severity: 'error',
      from: { path: '^packages/core/src/payments/' },
      to: {
        path: '^packages/core/src/',
        pathNot: '^packages/core/src/(payments/|context\\.ts$|pricing\\.ts$)',
      },
    },
    {
      name: 'core-cash-only-context-and-cash',
      severity: 'error',
      from: { path: '^packages/core/src/payments/cash/' },
      to: {
        path: '^packages/core/src/',
        pathNot: '^packages/core/src/(payments/cash/|context\\.ts$)',
      },
    },
    {
      name: 'postgres-payments-only-existing-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/payments/',
        pathNot: '(\\.test\\.ts$|-fixture\\.ts$)',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(payments/|database\\.ts$|guards/|schema/|entry-group-activity\\.ts$|entry-status-category\\.ts$|entry-admin-invoice\\.ts$|mail-branding\\.ts$|mail-outbox\\.ts$|participants/access/participant-access-token\\.ts$|participants/notifications/participant-notification-(mail|settings)\\.ts$)',
      },
    },
    {
      name: 'postgres-cash-only-ledger-and-session-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/payments/cash/',
        pathNot: '(\\.test\\.ts$|-fixture\\.ts$)',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(payments/cash/|database\\.ts$|payments/(billing-payments|payment-settings|payments-area-common)\\.ts$)',
      },
    },
    {
      name: 'core-bank-only-context-and-bank',
      severity: 'error',
      from: { path: '^packages/core/src/payments/bank/' },
      to: {
        path: '^packages/core/src/',
        pathNot: '^packages/core/src/(payments/bank/|context\\.ts$)',
      },
    },
    {
      name: 'postgres-bank-only-ledger-and-read-support',
      severity: 'error',
      from: {
        path: '^packages/adapter-postgres/src/payments/bank/',
        pathNot: '(\\.test\\.ts$|-fixture\\.ts$)',
      },
      to: {
        path: '^packages/adapter-postgres/src/',
        pathNot:
          '^packages/adapter-postgres/src/(payments/bank/|database\\.ts$|payments/(billing-payments|payments-area-common)\\.ts$)',
      },
    },
    {
      name: 'ui-only-imported-by-app',
      severity: 'error',
      from: { path: '^packages/(?!app/|ui/)' },
      to: { path: '^packages/ui/' },
    },
    {
      name: 'no-product-imports-in-core-contracts',
      severity: 'error',
      from: { path: '^packages/(core|contracts)/' },
      to: { path: '^packages/(?!core/|contracts/)' },
    },
    {
      name: 'adapter-core-only',
      severity: 'error',
      from: { path: '^packages/adapter-(?!postgres/)[^/]+/' },
      to: { path: '^packages/(?!core/)' },
    },
    {
      name: 'adapter-postgres-core-only',
      severity: 'error',
      from: { path: '^packages/adapter-postgres/' },
      to: { path: '^packages/(?!core/|adapter-postgres/)' },
    },
    {
      name: 'core-contracts-app-no-adapters',
      severity: 'error',
      from: { path: '^packages/(core|contracts|app)/' },
      to: { path: '^packages/adapter-' },
    },
    {
      name: 'frontend-no-server-imports',
      severity: 'error',
      from: { path: '^packages/(app|site)/' },
      to: { path: '^packages/(core|api|worker|adapter-[^/]+)/' },
    },
    {
      name: 'api-worker-no-app-imports',
      severity: 'error',
      from: { path: '^packages/(api|worker)/' },
      to: { path: '^packages/app/' },
    },
    {
      name: 'api-worker-no-cross-imports',
      severity: 'error',
      from: { path: '^packages/api/' },
      to: { path: '^packages/worker/' },
    },
    {
      name: 'worker-api-no-cross-imports',
      severity: 'error',
      from: { path: '^packages/worker/' },
      to: { path: '^packages/api/' },
    },
    {
      name: 'core-no-provider-or-node-io',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: {
        path: '^(node:)?(fs|fs/promises|path|http|https|net|tls|child_process|worker_threads)$|(^|/)(aws-sdk|@aws-sdk/|stripe|pg)(/|$)',
      },
    },
    {
      name: 'contracts-no-provider-or-node-io',
      severity: 'error',
      from: { path: '^packages/contracts/' },
      to: {
        path: '^(node:)?(fs|fs/promises|path|http|https|net|tls|child_process|worker_threads)$|(^|/)(aws-sdk|@aws-sdk/|stripe|pg)(/|$)',
      },
    },
  ],
  options: {
    exclude: { path: '(\\.test\\.|/dist/)' },
    doNotFollow: { path: 'node_modules' },
    enhancedResolveOptions: { exportsFields: ['exports'] },
    tsConfig: { fileName: '.dependency-cruiser.tsconfig.json' },
  },
};
