import { MobileGlyph, type MobileGlyphName } from './MobileGlyph.js';

export type FloatingTab = {
  id: string;
  label: string;
  glyph: MobileGlyphName;
};

/**
 * Phone navigation: a floating glass pill with the main destinations (the
 * current one as a tonal pill with its label, the others as icons) and a round
 * search button beside it. No classic tab bar; further destinations live in the
 * account sheet and the Nachrichten/Tickets segment.
 */
export function FloatingNavigation({
  tabs,
  current,
  onNavigate,
  onSearch,
  searchLabel,
  ariaLabel,
}: {
  tabs: readonly FloatingTab[];
  /** null while a destination outside the tabs (documents, settings) is open. */
  current: string | null;
  onNavigate: (id: string) => void;
  onSearch: () => void;
  searchLabel: string;
  ariaLabel: string;
}) {
  return (
    <div className="nb-float-nav">
      <nav className="nb-float-tabs" aria-label={ariaLabel}>
        {tabs.map((tab) => {
          const active = tab.id === current;
          return (
            <button
              key={tab.id}
              type="button"
              className={`nb-float-tab${active ? ' is-current' : ''}`}
              aria-label={tab.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(tab.id)}
            >
              <MobileGlyph name={tab.glyph} />
              {active && <span>{tab.label}</span>}
            </button>
          );
        })}
      </nav>
      <button
        type="button"
        className="nb-float-search"
        aria-label={searchLabel}
        aria-haspopup="dialog"
        onClick={onSearch}
      >
        <MobileGlyph name="search" />
      </button>
    </div>
  );
}
