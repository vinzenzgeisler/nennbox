import { useContext, useState, type ReactNode } from 'react';
import { MobileGlyph, MobilePageHeader, MobileRow } from '@nennbox/ui';
import { MobileShellContext } from '../shell/MobileShellContext.js';

/** Documents keep the export editor and download history one tap away. */
export function MobileDocuments({
  form,
  history,
  children,
}: {
  form: ReactNode;
  history: ReactNode;
  children?: ReactNode;
}) {
  const { navigate } = useContext(MobileShellContext);
  const [page, setPage] = useState<'overview' | 'create' | 'history'>(
    'overview',
  );
  const titles = {
    overview: 'Dokumente',
    create: 'Nennliste als CSV',
    history: 'Bisherige Exporte',
  };
  return (
    <div className="nb-app-stack">
      <MobilePageHeader
        title={titles[page]}
        onBack={() =>
          page === 'overview' ? navigate('overview') : setPage('overview')
        }
        backLabel={
          page === 'overview' ? 'Zurück zur Übersicht' : 'Alle Dokumente'
        }
      />
      {children}
      {page === 'overview' && (form || history) ? (
        <ul className="nb-mrows nb-mgroup" aria-label="Dokumente">
          <MobileRow
            title={titles.create}
            value={<MobileGlyph name="chevron" className="nb-mrow-chevron" />}
            onOpen={() => setPage('create')}
          />
          <MobileRow
            title={titles.history}
            value={<MobileGlyph name="chevron" className="nb-mrow-chevron" />}
            onOpen={() => setPage('history')}
          />
        </ul>
      ) : page === 'create' ? (
        form
      ) : (
        history
      )}
    </div>
  );
}
