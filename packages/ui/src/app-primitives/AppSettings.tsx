import { useState, type ReactNode } from 'react';
import { useHeldHeight } from './useHeldHeight.js';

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
  const [heldRef, holdOnClick] = useHeldHeight<HTMLDivElement>(
    '.nb-app-settings-nav a',
  );
  return (
    <div
      className={`nb-app-settings${aside ? ' has-aside' : ''}`}
      onClickCapture={holdOnClick}
    >
      {navigation}
      <div className="nb-app-stack" ref={heldRef}>
        {children}
      </div>
      {aside && (
        <aside className="nb-app-stack" aria-label="Hilfe und Vorschau">
          {aside}
        </aside>
      )}
    </div>
  );
}
type SettingsNavLeaf = { id: string; label: string };
type SettingsNavItem = SettingsNavLeaf & {
  /** Sub-items open inside the menu below the active item; there is no second menu. */
  children?: ReadonlyArray<SettingsNavLeaf>;
};

/** Arrow keys walk the visible links; the toggles stay reachable with Tab. Closed groups are inert. */
const focusable = (nav: HTMLElement) =>
  Array.from(nav.querySelectorAll<HTMLElement>('a[href]')).filter(
    (element) => !element.closest('[inert]'),
  );

export function AppSettingsNav({
  items,
  activeId,
  onSelect,
  navRef,
}: {
  items: ReadonlyArray<SettingsNavItem>;
  activeId: string;
  onSelect: (id: string) => void;
  navRef?: React.Ref<HTMLElement>;
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string, open: boolean) =>
    setClosed((current) => {
      const next = new Set(current);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  const link = (
    item: SettingsNavLeaf,
    current: boolean,
    parent?: string,
    hasChildren = false,
  ) => (
    <a
      key={item.id}
      href={`#${item.id}`}
      data-group={parent}
      data-item={parent ? undefined : item.id}
      aria-current={current}
      onClick={(event) => {
        event.preventDefault();
        if (hasChildren) toggle(item.id, true);
        onSelect(item.id);
      }}
    >
      {item.label}
    </a>
  );
  return (
    <nav
      ref={navRef}
      className="nb-app-settings-nav"
      aria-label="Abschnittsnavigation"
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        const group = target.dataset.group;
        const entry = items.find(
          (item) => item.id === (group ?? target.dataset.item),
        );
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          if (!entry?.children?.length || group) return;
          event.preventDefault();
          toggle(entry.id, event.key === 'ArrowRight');
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
          return;
        const all = focusable(event.currentTarget);
        const at = all.indexOf(target);
        if (at < 0) return;
        event.preventDefault();
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? all.length - 1
              : Math.min(
                  Math.max(at + (event.key === 'ArrowUp' ? -1 : 1), 0),
                  all.length - 1,
                );
        all[next]?.focus();
      }}
    >
      {items.map((item) => {
        const children = item.children ?? [];
        const current =
          item.id === activeId ||
          children.some((child) => child.id === activeId);
        const open = children.length > 0 && current && !closed.has(item.id);
        return (
          <div key={item.id} className="nb-app-settings-group">
            <div className="nb-app-settings-item" data-item={item.id}>
              {link(item, current, undefined, children.length > 0)}
              {children.length > 0 && (
                <button
                  type="button"
                  className="nb-app-settings-toggle"
                  data-item={item.id}
                  aria-expanded={open}
                  aria-controls={`nb-settings-sub-${item.id}`}
                  aria-label={item.label}
                  onClick={() => toggle(item.id, !open)}
                >
                  <span aria-hidden="true">›</span>
                </button>
              )}
            </div>
            {children.length > 0 && (
              <div
                id={`nb-settings-sub-${item.id}`}
                className={`nb-app-settings-sub${open ? ' is-open' : ''}`}
                inert={!open}
              >
                <div>
                  {children.map((child) =>
                    link(child, child.id === activeId, item.id),
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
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
