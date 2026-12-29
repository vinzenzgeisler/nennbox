import type { ReactNode } from 'react';

/** N5 settings: section navigation, a readable form column and optional help. */
export function AppSettingsLayout({
  navigation,
  children,
  aside,
}: {
  navigation: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className={`nb-app-settings${aside ? ' has-aside' : ''}`}>
      {navigation}
      <div className="nb-app-stack">{children}</div>
      {aside && (
        <aside className="nb-app-stack" aria-label="Hilfe und Vorschau">
          {aside}
        </aside>
      )}
    </div>
  );
}
export function AppSettingsNav({
  items,
  activeId,
  onSelect,
  navRef,
}: {
  items: ReadonlyArray<{ id: string; label: string }>;
  activeId: string;
  onSelect: (id: string) => void;
  navRef?: React.Ref<HTMLElement>;
}) {
  return (
    <nav
      ref={navRef}
      className="nb-app-settings-nav"
      aria-label="Abschnittsnavigation"
    >
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          aria-current={item.id === activeId}
          onClick={(event) => {
            event.preventDefault();
            onSelect(item.id);
          }}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
export function AppPreviewCard({ children }: { children: ReactNode }) {
  return <div className="nb-app-preview-card">{children}</div>;
}

/** Entry card of the settings hub: where something lives, in one line, with a way in. */
export function AppSettingsCard({
  title,
  description,
  status,
  onClick,
}: {
  title: string;
  description: string;
  status?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="nb-app-settings-card" onClick={onClick}>
      <span className="nb-app-settings-card-text">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      {status}
      <span className="nb-app-settings-card-arrow" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** A bordered group of settings destinations, with shared row separators. */
export function AppSettingsList({ children }: { children: ReactNode }) {
  return <div className="nb-app-settings-list">{children}</div>;
}

/** Local editor columns, responsive to the available content width, not the shell. */
export function AppSettingsEditor({
  children,
  preview,
  secondary,
}: {
  children: ReactNode;
  preview: ReactNode;
  secondary?: ReactNode;
}) {
  return (
    <div className="nb-app-settings-editor">
      <div className="nb-app-settings-editor-columns">
        <div className="nb-app-stack">{children}</div>
        <aside aria-label="Live-Vorschau">{preview}</aside>
        {secondary && (
          <div className="nb-app-stack nb-app-settings-editor-secondary">
            {secondary}
          </div>
        )}
      </div>
    </div>
  );
}

/** Keeps configurable field rows together without introducing another card. */
export function AppSettingsFields({
  children,
  appearance = 'plain',
}: {
  children: ReactNode;
  appearance?: 'plain' | 'card';
}) {
  return (
    <div
      className={
        'nb-app-settings-fields' +
        (appearance === 'card' ? ' nb-app-section-card' : '')
      }
    >
      {children}
    </div>
  );
}
