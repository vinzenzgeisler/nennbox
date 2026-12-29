import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { useAdminRoute } from './useAdminRoute.js';
import { entriesRootUrl } from './adminNavigation.js';

it('provides a neutral server snapshot without accessing browser state', () => {
  function Route() {
    const route = useAdminRoute();
    return <span>{route?.view ?? 'initial'}</span>;
  }
  expect(renderToStaticMarkup(<Route />)).toBe('<span>initial</span>');
  expect(entriesRootUrl()).toBe('/app');
});
