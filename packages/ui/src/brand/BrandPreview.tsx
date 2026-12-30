import type { CSSProperties } from 'react';
/** Compact, non-interactive preview of public headers using the runtime brand tokens. */
export function BrandPreview({
  primary,
  foreground,
  accent,
  accentForeground,
  rounded,
  mobile,
  title,
  club,
  welcome,
  logo,
  image,
  kind,
}: {
  primary: string;
  foreground: string;
  accent: string;
  accentForeground: string;
  rounded: boolean;
  mobile: boolean;
  title: string;
  club: string;
  welcome?: string;
  logo?: string;
  image?: string;
  kind: 'form' | 'participant';
}) {
  return (
    <div
      className="nb-brand-preview"
      data-mobile={mobile}
      data-kind={kind}
      style={
        {
          '--brand-primary': primary,
          '--brand-primary-text': foreground,
          '--brand-accent': accent,
          '--brand-accent-text': accentForeground,
          '--brand-radius': rounded ? '6px' : '0px',
        } as CSSProperties
      }
    >
      <header>
        {logo && <img src={logo} alt="" />}
        <strong>{club}</strong>
      </header>
      {image && kind === 'form' && (
        <img className="nb-brand-preview-image" src={image} alt="" />
      )}
      <div className="nb-brand-preview-body">
        <h3>{title}</h3>
        {welcome && kind === 'form' && <p>{welcome}</p>}
        <span className="nb-brand-preview-accent" aria-hidden="true">
          ●
        </span>
      </div>
    </div>
  );
}
