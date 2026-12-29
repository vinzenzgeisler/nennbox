import { Breadcrumbs } from '@nennbox/ui';
import type { ComponentProps } from 'react';
import { ShellEventPicker } from './ShellEventPicker.js';
import { buildAdminRoute, navigateAdmin } from './adminRoute.js';
import { useAdminRoute } from './useAdminRoute.js';
import type { View } from './navigationRegistry.js';
import { adminSectionLabel, adminViewLabel } from './adminRouteLabels.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { entriesRootUrl } from './adminNavigation.js';
export function ShellBreadcrumbs({
  view,
  ...picker
}: ComponentProps<typeof ShellEventPicker> & { view: View }) {
  const route = useAdminRoute();
  const settings = ['account', 'setup', 'workflow', 'modules'].includes(view);
  const en = detectAuthLocale() === 'en';
  const slug =
    route?.eventSlug ??
    picker.events.find((event) => event.id === picker.activeEvent)?.slug ??
    '';
  const items = [
    {
      label: settings
        ? en
          ? 'Settings'
          : 'Einstellungen'
        : adminViewLabel(view, en),
      href:
        view === 'entries'
          ? entriesRootUrl()
          : buildAdminRoute({
              eventSlug: slug,
              view: settings ? 'account' : view,
            }),
    },
  ];
  if (settings && route?.section)
    items.push({
      label: adminSectionLabel(route.section, en),
      href: buildAdminRoute({ ...route }),
    });
  if (route?.entryId) {
    items.push({
      label: en ? 'Entry' : 'Nennung',
      href: buildAdminRoute({ ...route, tab: 'overview' }),
    });
    if (route.tab && route.tab !== 'overview')
      items.push({
        label:
          {
            documents: en ? 'Documents' : 'Unterlagen',
            messages: en ? 'Messages' : 'Nachrichten',
            history: en ? 'History' : 'Verlauf',
          }[route.tab] ?? route.tab,
        href: buildAdminRoute(route),
      });
  }
  return (
    <Breadcrumbs
      label={en ? 'Breadcrumb' : 'Brotkrümel'}
      className="nb-shell-event-breadcrumb"
      leading={<ShellEventPicker {...picker} />}
      items={items.map((item) => ({
        ...item,
        onClick: (event) => {
          event.preventDefault();
          navigateAdmin(item.href);
        },
      }))}
    />
  );
}
