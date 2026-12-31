import { Menu, MenuItem } from '../menu/Menu.js';

/** A column trigger: selected values stay visible even when the menu is closed. */
export function DataTableColumnMenu({
  label,
  groups = [],
  actions = [],
  resetLabel,
  onReset,
}: {
  label: string;
  groups?: readonly {
    label: string;
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }[];
  actions?: readonly {
    label: string;
    selected?: boolean;
    onSelect: () => void;
  }[];
  resetLabel: string;
  onReset?: (() => void) | undefined;
}) {
  const active = groups.filter((group) => group.value !== '');
  const selected = active.map(
    (group) =>
      group.options.find((option) => option.value === group.value)?.label ??
      group.value,
  );
  return (
    <Menu
      label={label}
      summary={
        <span
          className="nb-column-menu-label"
          data-active={active.length > 0 || undefined}
        >
          <span>{label} ▾</span>
          {selected.length > 0 && <small>{selected.join(' · ')}</small>}
        </span>
      }
    >
      {groups.map((group) => (
        <div role="group" aria-label={group.label} key={group.label}>
          {groups.length > 1 && (
            <span className="nb-column-menu-group">{group.label}</span>
          )}
          {group.options.map((option) => (
            <MenuItem
              key={option.value}
              checked={group.value === option.value}
              onClick={() => group.onChange(option.value)}
            >
              {option.label}
            </MenuItem>
          ))}
        </div>
      ))}
      {active.length > 0 && onReset && (
        <MenuItem onClick={onReset}>{resetLabel}</MenuItem>
      )}
      {groups.length > 0 && actions.length > 0 && <div role="separator" />}
      {actions.map((action) => (
        <MenuItem
          key={action.label}
          checked={action.selected}
          onClick={action.onSelect}
        >
          {action.label}
        </MenuItem>
      ))}
    </Menu>
  );
}
