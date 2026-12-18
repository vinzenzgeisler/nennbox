module.exports = {
  forbidden: [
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
          '^packages/adapter-postgres/src/(payments/|database\\.ts$|guards/|schema/|entry-group-activity\\.ts$|entry-status-category\\.ts$|entry-admin-invoice\\.ts$|mail-branding\\.ts$|mail-outbox\\.ts$|participant-access-token\\.ts$|participant-notification-(mail|settings)\\.ts$)',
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
