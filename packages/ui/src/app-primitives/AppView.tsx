import {
  useId,
  type ReactNode,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export function AppView({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <div className={className ? `nb-app-view ${className}` : 'nb-app-view'}>
      {children}
    </div>
  );
}
export function AppGrid({
  children,
  columns = 'auto',
}: {
  children: ReactNode;
  columns?: 'auto' | 'two';
}) {
  return <div className={`nb-app-grid nb-app-grid-${columns}`}>{children}</div>;
}
export function AppSection({
  title,
  description,
  children,
  role,
  hideTitle,
  appearance = 'plain',
  status,
  action,
}: {
  role?: 'group';
  appearance?: 'plain' | 'card';
  status?: ReactNode;
  /** The one main action of this section, shown beside its title. */
  action?: ReactNode;
  title: string;
  /** The surrounding container (e.g. a sheet) already shows this title: keep only the accessible name. */
  hideTitle?: boolean;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      className={`nb-app-section${appearance === 'card' ? ' nb-app-section-card' : ''}`}
      role={role}
      aria-labelledby={hideTitle ? undefined : id}
      aria-label={hideTitle ? title : undefined}
    >
      <header className={action ? 'nb-app-section-head-action' : undefined}>
        {!hideTitle && <h2 id={id}>{title}</h2>}
        {status && <span className="nb-app-section-status">{status}</span>}
        {description && <p>{description}</p>}
        {action && <div className="nb-app-section-action">{action}</div>}
      </header>
      <div className="nb-app-stack">{children}</div>
    </section>
  );
}
export function AppNotice({
  children,
  tone = 'warning',
  title,
}: {
  children: ReactNode;
  tone?: 'warning' | 'error' | 'success' | 'info';
  title?: string;
}) {
  return (
    <div
      className={`nb-app-notice nb-app-notice-${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {title && <strong>{title}</strong>}
      <div className="nb-app-inline">{children}</div>
    </div>
  );
}
export function AppEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="nb-app-empty">
      <h2>{title}</h2>
      <p>{description}</p>
      {action && <div>{action}</div>}
    </div>
  );
}
export function AppValueRow({
  label,
  children,
  hint,
}: {
  label: ReactNode;
  children: ReactNode;
  /** Note directly under this row (pattern "Am Feld"). */
  hint?: ReactNode;
}) {
  return (
    <div className="nb-app-value-row">
      <span>{label}</span>
      <strong>{children}</strong>
      {hint && <p className="nb-app-value-hint">{hint}</p>}
    </div>
  );
}
export function AppChoiceGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="nb-app-choices">
      <legend>{label}</legend>
      <div className="nb-app-inline">{children}</div>
    </fieldset>
  );
}
export function AppTable({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="nb-app-table-scroll">
      <table className="nb-app-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function AppTextInput({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const hintId = useId();
  return (
    <label className="nb-app-input">
      <span>{label}</span>
      <input
        {...props}
        aria-label={props['aria-label'] ?? label}
        aria-describedby={hint ? hintId : props['aria-describedby']}
        className="nb-app-field"
      />
      {hint && <small id={hintId}>{hint}</small>}
    </label>
  );
}
export function AppSelect({
  label,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="nb-app-input">
      <span>{label}</span>
      <span className="nb-app-select-control">
        <select {...props} className="nb-app-field nb-app-select" />
      </span>
    </label>
  );
}
export function AppTextarea({
  label,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
}) {
  const hintId = useId();
  return (
    <label className="nb-app-input">
      <span>{label}</span>
      <textarea
        {...props}
        aria-label={props['aria-label'] ?? label}
        aria-describedby={hint ? hintId : props['aria-describedby']}
        className="nb-app-field"
      />
      {hint && <small id={hintId}>{hint}</small>}
    </label>
  );
}
