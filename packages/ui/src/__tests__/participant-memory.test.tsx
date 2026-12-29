// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ParticipantMemoryFields,
  ParticipantMemoryGrid,
  ParticipantMemoryGroup,
  ParticipantMemoryVehicle,
} from '../participant/ParticipantMemory.js';

describe('participant memory production primitives', () => {
  it('switches an entire group while retaining individually editable disclosed fields', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const toggle = vi.fn();
    try {
      await act(async () =>
        root.render(
          <ParticipantMemoryGroup
            label="Anschrift"
            detailsLabel="Details prüfen"
            items={[
              {
                id: 'street',
                label: 'Straße',
                preview: 'Bergstraße 12',
                selected: true,
              },
              { id: 'city', label: 'Ort', preview: 'Bonn', selected: false },
            ]}
            onToggle={toggle}
          />,
        ),
      );
      expect(
        container.querySelector('button')!.getAttribute('aria-pressed'),
      ).toBe('mixed');
      expect(container.querySelector('details')!.open).toBe(false);
      expect(container.querySelectorAll('input')).toHaveLength(2);
      await act(async () => container.querySelector('button')!.click());
      expect(toggle.mock.calls).toEqual([
        ['street', true],
        ['city', true],
      ]);
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
  it('keeps selection controlled and announces the individual preview without hiding its label', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const toggle = vi.fn();
    try {
      await act(async () =>
        root.render(
          <ParticipantMemoryGrid>
            <ParticipantMemoryFields
              items={[
                {
                  id: 'phone',
                  label: 'Telefon',
                  preview: '+49 171 1234567',
                  selected: false,
                },
              ]}
              onToggle={toggle}
            />
            <ParticipantMemoryVehicle
              label="Yamaha TZ 250"
              description="1981 · 250 cm³"
            />
          </ParticipantMemoryGrid>,
        ),
      );
      const checkbox = container.querySelector<HTMLInputElement>('input')!;
      expect(checkbox.checked).toBe(false);
      expect(checkbox.getAttribute('aria-description')).toBe('+49 171 1234567');
      expect(checkbox.closest('label')!.textContent).toBe('Telefon');
      await act(async () => checkbox.click());
      expect(toggle).toHaveBeenCalledWith('phone', true);
      expect(container.textContent).toContain('Yamaha TZ 250');
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
  it('owns its responsive two-column layout in the library, not app CSS', () => {
    const css = readFileSync(
      'packages/ui/src/participant/participant-memory.css',
      'utf8',
    );
    expect(css).toContain('repeat(2, minmax(0, 1fr))');
    expect(css).toContain('@media (width <= 700px)');
    expect(css).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(
      readFileSync('packages/ui/src/participant/participant.css', 'utf8'),
    ).toContain("@import url('./participant-memory.css')");
  });
});
