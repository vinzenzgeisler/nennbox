import { useEffect, useState } from 'react';

export type PortalPage =
  | 'overview'
  | 'entry'
  | 'requests'
  | 'documents'
  | 'payment'
  | 'messages'
  | 'settings';
const pages: PortalPage[] = [
  'overview',
  'entry',
  'requests',
  'documents',
  'payment',
  'messages',
  'settings',
];
function currentPage(): PortalPage {
  const hash = location.hash.slice(1).replace(/^portal-/, '');
  return pages.includes(hash as PortalPage) ? (hash as PortalPage) : 'overview';
}
/** Section navigation never redeems a link or reloads the scoped participant projection. */
export function usePortalPage() {
  const [page, setPage] = useState<PortalPage>(currentPage);
  useEffect(() => {
    const heading = [
      ...document.querySelectorAll<HTMLHeadingElement>(
        '.nb-participant-main h1',
      ),
    ].find((node) => !node.closest('[hidden]'));
    heading?.focus({ preventScroll: true });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [page]);
  useEffect(() => {
    const change = () => setPage(currentPage());
    window.addEventListener('hashchange', change);
    window.addEventListener('popstate', change);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('popstate', change);
    };
  }, []);
  return page;
}
