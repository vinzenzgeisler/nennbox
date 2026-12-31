import { useState } from 'react';
import { DataTable, DataTableColumnMenu } from '@nennbox/ui';

export function GalleryColumnMenus() {
  const [value, setValue] = useState('m4');
  const [direction, setDirection] = useState('asc');
  return (
    <section>
      <h3>DataTable · Spaltenfilter</h3>
      <DataTable
        headers={['Klasse']}
        headerCells={[
          <DataTableColumnMenu
            key="class"
            label="Klasse"
            resetLabel="Spaltenfilter zurücksetzen"
            groups={[
              {
                label: 'Klasse',
                value,
                onChange: setValue,
                options: [
                  { value: '', label: 'Alle' },
                  { value: 'm4', label: 'M4 · 250' },
                  { value: 'm5', label: 'M5 · 500' },
                ],
              },
            ]}
            actions={['asc', 'desc'].map((next) => ({
              label:
                next === 'asc'
                  ? 'Aufsteigend sortieren'
                  : 'Absteigend sortieren',
              selected: direction === next,
              onSelect: () => setDirection(next),
            }))}
            onReset={() => setValue('')}
          />,
        ]}
      >
        {(direction === 'asc' ? ['m4', 'm5'] : ['m5', 'm4'])
          .filter((id) => !value || value === id)
          .map((id) => (
            <tr key={id}>
              <td>{id === 'm4' ? 'M4 · 250' : 'M5 · 500'}</td>
            </tr>
          ))}
      </DataTable>
    </section>
  );
}
