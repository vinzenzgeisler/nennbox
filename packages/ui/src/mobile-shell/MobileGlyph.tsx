import React from 'react';

export type MobileGlyphName =
  | 'home'
  | 'list'
  | 'euro'
  | 'chat'
  | 'search'
  | 'chevron'
  | 'back'
  | 'down'
  | 'swap'
  | 'close'
  | 'more';

const paths: Record<MobileGlyphName, React.ReactNode> = {
  home: (
    <path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z" />
  ),
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="0.9" fill="currentColor" />
      <circle cx="4.5" cy="12" r="0.9" fill="currentColor" />
      <circle cx="4.5" cy="18" r="0.9" fill="currentColor" />
    </>
  ),
  euro: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.7a4.2 4.2 0 1 0 0 6.6M7.5 10.8h5.5M7.5 13.2h5" />
    </>
  ),
  chat: <path d="M4 12a8 7.2 0 1 1 3.4 5.9L4 19l1.1-3.4A7.1 7.1 0 0 1 4 12z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  chevron: <path d="M9 5l7 7-7 7" />,
  back: <path d="M15 5l-7 7 7 7" />,
  down: <path d="M6.5 9.5l5.5 5.5 5.5-5.5" />,
  swap: <path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" />
    </>
  ),
};

/** Rounded 24 px line glyphs of the phone layout; decorative unless `label` is set. */
export function MobileGlyph({
  name,
  label,
  className = '',
}: {
  name: MobileGlyphName;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      className={`nb-glyph ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {paths[name]}
    </svg>
  );
}
