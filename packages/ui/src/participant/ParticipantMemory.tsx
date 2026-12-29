import type { ReactNode } from 'react';
import { Checkbox } from '../choice/Choice.js';
import { Button } from '../button/Button.js';
import { Disclosure } from '../disclosure/Disclosure.js';

/** Compact group switch with an explicit, individually editable preview. */
export function ParticipantMemoryGroup({
  label,
  detailsLabel,
  items,
  disabled = false,
  onToggle,
}: Parameters<typeof ParticipantMemoryFields>[0] & {
  label: string;
  detailsLabel: string;
}) {
  if (!items.length) return null;
  const all = items.every((item) => item.selected);
  const some = items.some((item) => item.selected);
  return (
    <div className="nb-participant-memory-field">
      <Button
        variant="text"
        aria-pressed={all ? true : some ? 'mixed' : false}
        disabled={disabled}
        onClick={() => items.forEach((item) => onToggle(item.id, !all))}
      >
        {all ? '✓ ' : some ? '− ' : ''}
        {label}
      </Button>
      <p>{items.map((item) => item.preview).join(' · ')}</p>
      <Disclosure label={detailsLabel}>
        <ParticipantMemoryFields
          items={items}
          disabled={disabled}
          onToggle={onToggle}
        />
      </Disclosure>
    </div>
  );
}

/** Shared responsive layout for memory offer and participant settings. */
export function ParticipantMemoryGrid({ children }: { children: ReactNode }) {
  return <div className="nb-participant-memory-grid">{children}</div>;
}

/** Explicit, individually selectable previews. Values never become input defaults here. */
export function ParticipantMemoryFields({
  items,
  disabled = false,
  onToggle,
}: {
  items: readonly {
    id: string;
    label: string;
    preview: string;
    selected: boolean;
  }[];
  disabled?: boolean;
  onToggle: (id: string, selected: boolean) => void;
}) {
  return (
    <div className="nb-participant-memory-fields">
      {items.map((item) => (
        <div key={item.id} className="nb-participant-memory-field">
          <Checkbox
            label={item.label}
            checked={item.selected}
            disabled={disabled}
            aria-description={item.preview}
            onChange={(event) => onToggle(item.id, event.target.checked)}
          />
          <p>{item.preview}</p>
        </div>
      ))}
    </div>
  );
}

export function ParticipantMemoryVehicle({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="nb-participant-memory-vehicle">
      <strong>{label}</strong>
      {description && <p>{description}</p>}
      {children}
    </div>
  );
}
