import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { BrandPreview } from './BrandPreview.js';
it('renders both public header variants with dynamic brand tokens and mobile width', () => {
  for (const kind of ['form', 'participant'] as const) {
    const html = renderToStaticMarkup(
      <BrandPreview
        kind={kind}
        primary="#663399"
        foreground="#FFFFFF"
        accent="#FFA500"
        accentForeground="#111A16"
        rounded
        mobile
        title="Hill climb"
        club="MSC"
        logo="/logo.png"
        image="/header.png"
        welcome="Welcome"
      />,
    );
    expect(html).toContain('--brand-primary:#663399');
    expect(html).toContain('data-mobile="true"');
    expect(html).toContain('/logo.png');
    expect(html.includes('Welcome')).toBe(kind === 'form');
  }
});
