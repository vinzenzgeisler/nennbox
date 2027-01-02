import React, { useEffect, useRef, useState } from 'react';
import { MobileGlyph } from './MobileGlyph.js';

/**
 * Phone page header: a large title (32/38) that shrinks into a slim blurred bar
 * (17/22) once it has scrolled away. The bar also carries the round back button
 * of detail pages and the trailing controls (menu, account). Brand and
 * breadcrumb do not exist here; the event only appears as a `kicker`.
 */
export function MobilePageHeader({
  title,
  titleId,
  description,
  kicker,
  lead,
  trailing,
  below,
  onBack,
  backLabel,
}: {
  title: string;
  titleId?: string | undefined;
  description?: React.ReactNode;
  /** Small line above the title, e.g. the event switch on the overview. */
  kicker?: React.ReactNode;
  /** Left side of the top bar when there is no back button, e.g. the event switch on the overview. */
  lead?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Under the title, e.g. the Nachrichten | Tickets segment. */
  below?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [condensed, setCondensed] = useState(false);
  useEffect(() => {
    const target = heading.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    // The bar is 48 px (plus the safe area) high: condense once the title passes under it.
    const observer = new IntersectionObserver(
      ([entry]) =>
        setCondensed(
          Boolean(
            entry && !entry.isIntersecting && entry.boundingClientRect.top < 0,
          ),
        ),
      { rootMargin: '-56px 0px 0px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [title]);
  return (
    <header className={`nb-mheader${condensed ? ' is-condensed' : ''}`}>
      <div className="nb-mheader-bar">
        <div className="nb-mheader-lead">
          {onBack && (
            <button
              type="button"
              className="nb-mheader-back"
              aria-label={backLabel ?? 'Zurück'}
              onClick={onBack}
            >
              <MobileGlyph name="back" />
            </button>
          )}
          {!onBack && lead}
        </div>
        <span className="nb-mheader-bar-title" aria-hidden="true">
          {title}
        </span>
        <div className="nb-mheader-trail">{trailing}</div>
      </div>
      <div className="nb-mheader-large">
        {kicker}
        <h1 id={titleId} ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {description && <p>{description}</p>}
        {below}
      </div>
    </header>
  );
}

/** Round profile button: a 36 px picture inside a 44 px target. */
export function AccountButton({
  initials,
  label,
  onClick,
}: {
  initials: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="nb-account-button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <span aria-hidden="true">{initials}</span>
    </button>
  );
}

/** Small switch (top bar lead or above the title) (event name plus switch symbol); opens its chooser. */
export function PageKicker({
  label,
  actionLabel,
  onClick,
}: {
  label: string;
  actionLabel: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="nb-mheader-kicker"
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <span>{label}</span>
      <MobileGlyph name="swap" label={actionLabel} />
    </button>
  );
}
