import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@nennbox/adapter-postgres';
import type {
  DeploymentMailProvider,
  PaymentProvider,
  ObjectStorageProvider,
} from '@nennbox/core';
import { composeWorkerTasks, createProductWorker } from './index.js';

describe('worker task composition', () => {
  it('registers artifact retention when object storage is configured', () => {
    const options = {
      db: {} as Database,
      edition: {
        deploymentMode: 'community' as const,
        organizationId: 'org-1',
      },
    };
    expect(createProductWorker(options).taskList).not.toHaveProperty(
      'artifact_cleanup',
    );
    expect(
      createProductWorker({
        ...options,
        storage: {} as ObjectStorageProvider,
      }).taskList,
    ).toHaveProperty('artifact_cleanup');
  });

  it('composes shared and assembly-owned handlers and runs the selected task', async () => {
    const shared = vi.fn(async () => {});
    const assembly = vi.fn(async () => {});
    const tasks = composeWorkerTasks(
      { 'shared.health-check': shared },
      { 'private-example.refresh': assembly },
    );
    await tasks['private-example.refresh']?.({}, { job: { id: 'job-1' } });
    expect(assembly).toHaveBeenCalledOnce();
    expect(shared).not.toHaveBeenCalled();
  });

  it('fails closed on invalid names and attempts to replace shared work', () => {
    const task = async () => {};
    expect(() =>
      composeWorkerTasks(
        { 'shared.health-check': task },
        { 'shared.health-check': task },
      ),
    ).toThrow(/already registered/);
    expect(() => composeWorkerTasks({ 'Capitalized.Task': task })).toThrow(
      /Invalid worker task name/,
    );
  });

  it('keeps global authentication tasks opt-in and validates their key without DB calls', () => {
    const base = {
      db: {} as Database,
      edition: {
        deploymentMode: 'community' as const,
        organizationId: 'org-1',
      },
    };
    expect(Object.keys(createProductWorker(base).taskList)).not.toContain(
      'staff_email_code',
    );
    const staffEmailCode = {
      provider: {} as DeploymentMailProvider,
      key: 'b'.repeat(64),
    };
    expect(
      Object.keys(createProductWorker({ ...base, staffEmailCode }).taskList),
    ).toEqual(
      expect.arrayContaining(['staff_email_code', 'staff_email_code_cleanup']),
    );
    expect(() =>
      createProductWorker({
        ...base,
        staffEmailCode: { ...staffEmailCode, key: '' },
      }),
    ).toThrow();
  });

  it('registers the refund retry job only when a payment provider is configured', () => {
    const base = {
      db: {} as Database,
      edition: { deploymentMode: 'cloud' as const },
    };
    expect(Object.keys(createProductWorker(base).taskList)).not.toContain(
      'payment_refund_retry',
    );
    expect(
      Object.keys(
        createProductWorker({
          ...base,
          payments: { provider: {} as PaymentProvider },
        }).taskList,
      ),
    ).toContain('payment_refund_retry');
  });
});
