import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// Basis-URL: Vorschau-URL bis docs.nennbox.com durch den Owner zugeordnet ist.
const site = process.env.DOCS_SITE_URL ?? 'https://docs.nennbox.com';

export default defineConfig({
  site,
  integrations: [
    starlight({
      title: 'NENNBOX Doku',
      description:
        'Dokumentation der NENNBOX Community: installieren, einrichten, betreiben.',
      logo: {
        light: './src/assets/signet-light.svg',
        dark: './src/assets/signet-dark.svg',
        alt: 'NENNBOX',
      },
      favicon: '/favicon.svg',
      defaultLocale: 'root',
      locales: {
        root: { label: 'Deutsch', lang: 'de' },
        en: { label: 'English', lang: 'en' },
        // Später: cs (Tschechisch), pl (Polnisch)
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/vinzenzgeisler/nennbox',
        },
      ],
      editLink: {
        baseUrl:
          'https://github.com/vinzenzgeisler/nennbox/edit/main/docs-site/',
      },
      customCss: ['./src/styles/nennbox.css'],
      sidebar: [
        {
          label: 'Start',
          translations: { en: 'Start' },
          items: [{ autogenerate: { directory: 'start' } }],
        },
        {
          label: 'Get started',
          translations: { en: 'Get started' },
          items: [{ autogenerate: { directory: 'get-started' } }],
        },
        {
          label: 'Anleitungen',
          translations: { en: 'Guides' },
          items: [{ autogenerate: { directory: 'anleitungen' } }],
        },
        {
          label: 'Selbst betreiben',
          translations: { en: 'Self-hosting' },
          items: [{ autogenerate: { directory: 'selbst-betreiben' } }],
        },
        { slug: 'faq' },
        { slug: 'glossar' },
        { slug: 'release-notes' },
        { slug: 'mitmachen' },
      ],
    }),
  ],
});
