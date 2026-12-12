import { expect, it } from 'vitest';
import { currentMobileTab, mobileTabs } from './mobileTabs.js';
import { APP_NAVIGATION_REGISTRY, type View } from './navigationRegistry.js';

const everything = () => true;

it('offers the four daily destinations in the floating bar', () => {
  expect(mobileTabs(everything).map((tab) => tab.id)).toEqual([
    'overview',
    'entries',
    'payments',
    'messages',
  ]);
});

it('leads the communication tab to Tickets when only those may be read', () => {
  const tabs = mobileTabs((id: View) => id !== 'messages');
  expect(tabs.map((tab) => tab.id)).toEqual([
    'overview',
    'entries',
    'payments',
    'tickets',
  ]);
});

it('highlights Nachrichten while Tickets are open and nothing for the account views', () => {
  const tabs = mobileTabs(everything);
  expect(currentMobileTab(tabs, 'tickets')).toBe('messages');
  expect(currentMobileTab(tabs, 'entries')).toBe('entries');
  expect(currentMobileTab(tabs, 'account')).toBeNull();
});

it('keeps every destination of the main navigation reachable on the phone', () => {
  // Floating bar, the Tickets segment under Nachrichten, and the account sheet
  // (Dokumente, Einstellungen; see MobileAccountSheet.test.tsx).
  const reachable = new Set<string>([
    ...mobileTabs(everything).map((tab) => tab.id),
    'tickets',
    'exports',
    'account',
  ]);
  const all = APP_NAVIGATION_REGISTRY.flatMap((group) =>
    group.items.map((item) => item.id),
  );
  expect(all.filter((id) => !reachable.has(id))).toEqual([]);
});
