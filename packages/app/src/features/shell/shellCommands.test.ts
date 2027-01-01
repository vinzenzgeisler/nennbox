import { describe, expect, it, vi } from 'vitest';
import {
  APP_NAVIGATION_REGISTRY,
  APP_SETTINGS_TARGETS,
} from './navigationRegistry.js';
import { settingsIndex } from '../team/settingsIndex.js';
import { entrySearchCommand, shellCommands } from './shellCommands.js';

const navigation = APP_NAVIGATION_REGISTRY.flatMap(
  (group) => group.items,
).concat(APP_SETTINGS_TARGETS);
const events = [
  { id: 'a', name: 'Straßenrennen 2027' },
  { id: 'b', name: 'Bergpreis 2027' },
];

describe('shellCommands', () => {
  it('lists settings first, then places of the navigation', () => {
    const commands = shellCommands({
      navigation,
      events,
      activeEvent: 'a',
      navigate: vi.fn(),
      changeEvent: vi.fn(),
    });
    expect(commands.map((item) => [item.group, item.label])).toEqual([
      ...settingsIndex
        .filter((entry) => entry.section !== 'modules')
        .map((entry) => ['Einstellungen', entry.label]),
      ['Einstellungen', 'Einstellungen'],
      ['Einstellungen', 'Nennungsablauf bearbeiten'],
      ['Einstellungen', 'Veranstaltung einrichten'],
      ['Einstellungen', 'Nennungsunterlagen bearbeiten'],
      ['Einstellungen', 'Nennformular bearbeiten'],
      ['Springen zu', 'Übersicht'],
      ['Springen zu', 'Nennungen'],
      ['Springen zu', 'Zahlungen'],
      ['Springen zu', 'Nachrichten'],
      ['Springen zu', 'Tickets'],
      ['Springen zu', 'Dokumente'],
      ['Springen zu', 'Veranstaltung wechseln'],
    ]);
  });
  it('opens only existing navigation targets', () => {
    const navigate = vi.fn();
    const commands = shellCommands({
      navigation,
      events,
      activeEvent: 'a',
      navigate,
      changeEvent: vi.fn(),
    });
    for (const command of commands) command.onSelect?.();
    const targets = new Set(navigation.map((item) => item.id));
    expect(
      navigate.mock.calls.every(([id]) => targets.has(id.split(':')[0])),
    ).toBe(true);
    expect(navigate).toHaveBeenCalledWith('account');
    const limited = shellCommands({
      navigation: navigation.filter((item) => item.id !== 'workflow'),
      events,
      activeEvent: 'a',
      navigate,
      changeEvent: vi.fn(),
    });
    expect(limited.some((item) => item.id === 'workflow')).toBe(false);
  });
  it('switches only to other events and hides the switch without one', () => {
    const changeEvent = vi.fn();
    const change = shellCommands({
      navigation,
      events,
      activeEvent: 'a',
      navigate: vi.fn(),
      changeEvent,
    }).find((item) => item.id === 'change-event')!;
    expect(change.children?.map((item) => item.label)).toEqual([
      'Bergpreis 2027',
    ]);
    change.children![0]!.onSelect?.();
    expect(changeEvent).toHaveBeenCalledWith('b');
    expect(
      shellCommands({
        navigation,
        events: events.slice(0, 1),
        activeEvent: 'a',
        navigate: vi.fn(),
        changeEvent,
      }).some((item) => item.id === 'change-event'),
    ).toBe(false);
  });
  it('turns the typed text into an entry search', () => {
    const search = vi.fn();
    const [item] = entrySearchCommand(search)('Berger');
    expect(item!.label).toBe('Nennungen nach „Berger“ suchen');
    item!.onSelect?.();
    expect(search).toHaveBeenCalledWith('Berger');
  });
});

it('offers module management only when the permitted target is present', () => {
  const navigate = vi.fn();
  const base = {
    navigation,
    events,
    activeEvent: 'a',
    navigate,
    changeEvent: vi.fn(),
  };
  expect(shellCommands(base).some((item) => item.id === 'modules')).toBe(false);
  const command = shellCommands({
    ...base,
    navigation: [
      ...navigation,
      { id: 'modules', label: 'Module', icon: 'settings' },
    ],
  }).find((item) => item.id === 'modules')!;
  expect(command.label).toBe('Module verwalten');
  expect(command.group).toBe('Einstellungen');
  command.onSelect?.();
  expect(navigate).toHaveBeenCalledWith('modules');
});

it('indexes actual custom fields only for accounts allowed to open settings', () => {
  const navigate = vi.fn();
  const options = {
    navigation,
    events,
    activeEvent: 'a',
    navigate,
    changeEvent: vi.fn(),
    extraSettings: [
      {
        id: 'custom-transponder',
        section: 'registration' as const,
        label: 'Eigener Transponder',
        keywords: ['Eigene Felder'],
      },
    ],
  };
  const command = shellCommands(options).find(
    (item) => item.id === 'setting-custom-transponder',
  )!;
  expect(command.label).toBe('Eigener Transponder');
  command.onSelect?.();
  expect(navigate).toHaveBeenCalledWith(
    'account:registration:Eigener%20Transponder',
  );
  expect(
    shellCommands({ ...options, navigation: [] }).some(
      (item) => item.id === command.id,
    ),
  ).toBe(false);
});

it('offers event settings but no automatic club mail or asset search controls', () => {
  const commands = shellCommands({
    navigation,
    events,
    activeEvent: 'a',
    navigate: vi.fn(),
    changeEvent: vi.fn(),
    eventScoped: true,
  });
  const labels = commands.map((command) => command.label);
  for (const label of [
    'Formular',
    'Teilnehmerbereich',
    'E-Mail-Vorlagen',
    'Erscheinungsbild',
    'Name der Vorlage',
  ])
    expect(labels).toContain(label);
  for (const label of [
    'Automatisch senden',
    'Logo auf hellem Grund',
    'Vereinsdaten',
    'Sicherheitsregeln',
  ])
    expect(labels).not.toContain(label);
});
