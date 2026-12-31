import { useEffect, useRef } from 'react';
import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from 'react';

type ActionTone = 'primary' | 'secondary' | 'ghost' | 'danger';
export function AppButton({
  tone = 'secondary',
  appearance = 'app',
  type = 'button',
  iconOnly = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ActionTone;
  /** Public payment pages keep the approved 44 px participant action. */
  appearance?: 'app' | 'registration';
  iconOnly?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      className={
        appearance === 'registration'
          ? `nb-reg-btn is-${tone === 'primary' ? 'primary' : 'ghost'} ${className}`
          : `nb-app-btn nb-app-btn-${tone}${iconOnly ? ' nb-app-icon-btn' : ''} ${className}`
      }
    />
  );
}
/** Link with the look of AppButton, e.g. to a public page in a new tab. */
export function AppButtonLink({
  tone = 'secondary',
  className = '',
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { tone?: ActionTone }) {
  return (
    <a
      {...props}
      className={`nb-app-btn nb-app-btn-${tone} ${className}`.trim()}
    />
  );
}
export function KeyboardHint({ children }: { children: ReactNode }) {
  return <kbd className="nb-app-kbd">{children}</kbd>;
}
export type AppStatus = 'offen' | 'vor' | 'zu' | 'neg' | 'ab';
export function AppStatusPill({
  status,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { status: AppStatus }) {
  return (
    <span {...props} className={`nb-app-pill nb-app-status-${status}`}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}
export function AppThumb({
  children,
  className = '',
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span className={`nb-app-thumb ${className}`}>
      {children ?? (
        <svg
          role="img"
          aria-label="Kein Fahrzeugbild"
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="10" cy="27" r="6" />
          <circle cx="30" cy="27" r="6" />
          <path d="M10 27l8-9h9l3 9M18 18l3-5h7" />
        </svg>
      )}
    </span>
  );
}
export function AppProgressDots({
  states,
  label,
}: {
  states: Array<'ok' | 'missing' | 'waiting' | 'na'>;
  label: string;
}) {
  return (
    <span className="nb-app-dots" role="img" aria-label={label}>
      {states.map((state, index) => (
        <i key={index} className={`nb-app-dot-${state}`} />
      ))}
    </span>
  );
}
export function AppField({
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`nb-app-field ${className}`} />;
}
export function AppChip({ children }: { children: ReactNode }) {
  return <span className="nb-app-chip">{children}</span>;
}
export function AppPopover({ children }: { children: ReactNode }) {
  return <div className="nb-app-popover">{children}</div>;
}
export function AppMenuItem({
  children,
  danger = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button
      {...props}
      className={`nb-app-menu-item${danger ? ' is-danger' : ''}`}
    >
      {children}
    </button>
  );
}
export function AppSegmented({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="nb-app-segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
export function AppCheckbox({
  label,
  visuallyHiddenLabel = false,
  indeterminate = false,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string;
  /** Keeps the label for assistive technology but draws only the box (list rows). */
  visuallyHiddenLabel?: boolean;
  /** Some, not all: drawn as a dash and announced as mixed; `checked` stays the "all" state. */
  indeterminate?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className="nb-app-checkbox">
      <input
        {...props}
        ref={input}
        type="checkbox"
        {...(visuallyHiddenLabel ? { 'aria-label': label } : {})}
      />
      <span aria-hidden="true" />
      {visuallyHiddenLabel ? null : label}
    </label>
  );
}
