import { rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const probes = [
  ...['access', 'memory', 'notifications'].flatMap((area) => [
    {
      path: 'packages/core/src/participants/' + area + '/__boundary_probe__.ts',
      source: "import * as tickets from '../../tickets.js';\nvoid tickets;\n",
      rule: 'core-participants-' + area + '-only-existing-support',
    },
    {
      path:
        'packages/adapter-postgres/src/participants/' +
        area +
        '/__boundary_probe__.ts',
      source: "import * as tickets from '../../tickets.js';\nvoid tickets;\n",
      rule: 'postgres-participants-' + area + '-only-existing-support',
    },
  ]),
  {
    path: 'packages/core/src/payments/__boundary_probe__.ts',
    source: "import * as tickets from '../tickets.js';\nvoid tickets;\n",
    rule: 'core-payments-only-context-and-pricing',
  },
  {
    path: 'packages/core/src/payments/cash/__boundary_probe__.ts',
    source: "import * as payments from '../payments.js';\nvoid payments;\n",
    rule: 'core-cash-only-context-and-cash',
  },
  {
    path: 'packages/adapter-postgres/src/payments/__boundary_probe__.ts',
    source: "import * as tickets from '../tickets.js';\nvoid tickets;\n",
    rule: 'postgres-payments-only-existing-support',
  },
  {
    path: 'packages/adapter-postgres/src/payments/cash/__boundary_probe__.ts',
    source:
      "import * as refunds from '../payment-refunds.js';\nvoid refunds;\n",
    rule: 'postgres-cash-only-ledger-and-session-support',
  },
  {
    path: 'packages/app/src/__boundary_probe__.ts',
    source:
      "import { organizationId } from '../../core/src/index.js';\nvoid organizationId;\n",
    rule: 'frontend-no-server-imports',
  },
  {
    path: 'packages/core/src/payments/bank/__boundary_probe__.ts',
    source: "import * as payments from '../payments.js';\nvoid payments;\n",
    rule: 'core-bank-only-context-and-bank',
  },
  {
    path: 'packages/adapter-postgres/src/payments/bank/__boundary_probe__.ts',
    source: "import * as tickets from '../../tickets.js';\nvoid tickets;\n",
    rule: 'postgres-bank-only-ledger-and-read-support',
  },
];

for (const probe of probes) {
  try {
    writeFileSync(probe.path, probe.source);
    const result = spawnSync(
      'npx',
      ['depcruise', '--config', '.dependency-cruiser.cjs', probe.path],
      { encoding: 'utf8' },
    );
    if (result.status === 0 || !result.stdout.includes(probe.rule)) {
      process.stderr.write(
        `Boundary probe did not reject ${probe.path} through ${probe.rule}.\n${result.stdout}${result.stderr}`,
      );
      process.exitCode = 1;
    } else {
      process.stdout.write(
        `Boundary probe correctly rejected ${probe.rule}.\n`,
      );
    }
  } finally {
    rmSync(probe.path, { force: true });
  }
}
