import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DataTable } from './DataTable.js';
it('renders accessible column headers', () => {
  expect(
    renderToStaticMarkup(<DataTable headers={['Fahrer']}>Rows</DataTable>),
  ).toContain('scope="col"');
});

it('replaces the text of a header cell with supplied content and keeps the others', () => {
  const html = renderToStaticMarkup(
    <DataTable
      headers={['Auswahl', 'Name']}
      headerCells={[<input key="all" type="checkbox" aria-label="Alle" />]}
    >
      Rows
    </DataTable>,
  );
  expect(html).toContain('aria-label="Alle"');
  expect(html).not.toContain('Auswahl');
  expect(html).toContain('>Name<');
});
