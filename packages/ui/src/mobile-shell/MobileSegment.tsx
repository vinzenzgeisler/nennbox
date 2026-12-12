import React from 'react';

export type MobileSegmentItem = {
  id: string;
  label: string;
  /** Small count after the label, e.g. unread tickets. */
  count?: number | undefined;
};

/** Two or three views of one area (Nachrichten | Tickets) as a segmented switch. */
export function MobileSegment({
  label,
  items,
  current,
  onChange,
}: {
  label: string;
  items: readonly MobileSegmentItem[];
  current: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="nb-mobile-segment" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === current}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count ? <span>{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
