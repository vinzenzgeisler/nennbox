import type { ReactNode } from 'react';
import { Checkbox } from '../choice/Choice.js';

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
