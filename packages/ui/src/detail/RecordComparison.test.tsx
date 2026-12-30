// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RecordComparison } from './RecordComparison.js';
it('marks differences in both records while leaving equal values quiet', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <RecordComparison
        headers={[<h3 key="a">Entry A</h3>, <h3 key="b">Entry B</h3>]}
        fields={[
          { key: 'name', label: 'Name', values: ['Anna', 'Anna'] },
          { key: 'vehicle', label: 'Vehicle', values: ['NSU', 'BMW'] },
        ]}
        summaries={['2/2', '1/2']}
        differentLabel="different"
      />,
    ),
  );
  expect(host.querySelectorAll('section')).toHaveLength(2);
  expect(host.querySelectorAll('[data-different]')).toHaveLength(2);
  expect(host.querySelectorAll('dt')[0]!.textContent).toBe('Name');
  expect(host.querySelector('[data-different]')!.textContent).toContain(
    'VehicledifferentNSU',
  );
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
