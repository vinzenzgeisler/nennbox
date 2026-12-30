import { useId, type ReactNode } from 'react';

export type ParticipantTab = { id: string; label: string; href: string };
export type ParticipantShellProps = {
  brand: ReactNode;
  tools: ReactNode;
  tabs: readonly ParticipantTab[];
  activeTab: string;
  children: ReactNode;
  footer?: ReactNode;
  navigationLabel?: string;
};

/** Menu B: page links, not an interactive tab widget or numbered form steps. */
export function ParticipantShell({
  brand,
  tools,
  tabs,
  activeTab,
  children,
  footer,
  navigationLabel = 'Teilnehmernavigation',
}: ParticipantShellProps) {
  return (
    <div className="nb-public-form nb-participant">
      <div className="nb-participant-bar">
        <header className="nb-participant-header">
          <div className="nb-participant-container nb-participant-header-inner">
            <div className="nb-participant-brand">{brand}</div>
            <div className="nb-participant-tools">{tools}</div>
          </div>
        </header>
        {tabs.length > 0 && (
          <nav
            className="nb-participant-container nb-participant-tabs"
            aria-label={navigationLabel}
          >
            {tabs.map(({ id, label, href }) => (
              <a
                key={id}
                href={href}
                aria-current={id === activeTab ? 'page' : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </div>
      <main className="nb-participant-container nb-participant-main">
        {children}
      </main>
      {footer && (
        <footer className="nb-participant-container nb-participant-footer">
          {footer}
        </footer>
      )}
    </div>
  );
}

export type ParticipantHeadingProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
};

export function ParticipantHeading({
  eyebrow,
  title,
  description,
  aside,
}: ParticipantHeadingProps) {
  return (
    <div className="nb-participant-heading">
      <div>
        {eyebrow && <p className="nb-participant-eyebrow">{eyebrow}</p>}
        <h1 tabIndex={-1}>{title}</h1>
        {description && (
          <div className="nb-participant-description">{description}</div>
        )}
      </div>
      {aside && <div className="nb-participant-heading-aside">{aside}</div>}
    </div>
  );
}

export type ParticipantCardProps = {
  eyebrow?: ReactNode;
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  emphasis?: boolean;
};

export function ParticipantCard({
  eyebrow,
  title,
  children,
  action,
  emphasis = false,
}: ParticipantCardProps) {
  const titleId = useId();
  return (
    <section
      className={`nb-participant-card${emphasis ? ' is-emphasis' : ''}`}
      aria-labelledby={title ? titleId : undefined}
    >
      {title && (
        <div className="nb-participant-card-title">
          {eyebrow && <p className="nb-participant-eyebrow">{eyebrow}</p>}
          <h2 id={titleId}>{title}</h2>
        </div>
      )}
      <div className="nb-participant-card-content">{children}</div>
      {action && <div className="nb-participant-card-action">{action}</div>}
    </section>
  );
}

export type ParticipantLink = {
  label: string;
  description?: string;
  href: string;
  icon?: ReactNode;
};
export type ParticipantLinksProps = {
  items: readonly ParticipantLink[];
  mobileOnly?: boolean;
  label?: string;
};

export function ParticipantLinks({
  items,
  mobileOnly = false,
  label = 'Deine Bereiche',
}: ParticipantLinksProps) {
  return (
    <nav
      className={`nb-participant-links${mobileOnly ? ' is-mobile-only' : ''}`}
      aria-label={label}
    >
      {items.map(({ label: text, description, href, icon }, index) => (
        <a key={index} href={href}>
          {icon && (
            <span className="nb-participant-link-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <span className="nb-participant-link-copy">
            <strong>{text}</strong>
            {description && <small>{description}</small>}
          </span>
          <span className="nb-participant-link-chevron" aria-hidden="true">
            ›
          </span>
        </a>
      ))}
    </nav>
  );
}

export type ParticipantBackLinkProps = { href: string; children: ReactNode };

export function ParticipantBackLink({
  href,
  children,
}: ParticipantBackLinkProps) {
  return (
    <a className="nb-participant-back" href={href}>
      <span aria-hidden="true">←</span>
      {children}
    </a>
  );
}
