/** Static placeholders: no animation, no repeated announcements, no false empty state. */
export function Skeleton({
  label,
  rows = 6,
  layout = 'list',
}: {
  label: string;
  rows?: number;
  layout?: 'list' | 'form';
}) {
  return (
    <section
      className={`nb-skeleton nb-skeleton-${layout}`}
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      <span className="nb-skeleton-label">{label}</span>
      <div aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div className="nb-skeleton-row" key={index}>
            <span />
            <span />
          </div>
        ))}
      </div>
    </section>
  );
}
