import React, { useId } from 'react';

export type RegistrationCardProps = Omit<
  React.FormHTMLAttributes<HTMLFormElement>,
  'title' | 'action'
> & {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  inset?: boolean;
  variant?: 'default' | 'step' | 'summary' | 'review';
  titleId?: string;
  beforeTitle?: React.ReactNode;
  ref?: React.Ref<HTMLFormElement>;
};

/** Cards share content semantics; the public form variants retain native form/aside structure. */
export function RegistrationCard({
  title,
  description,
  action,
  children,
  className = '',
  inset,
  variant = 'default',
  titleId,
  beforeTitle,
  ref,
  ...props
}: RegistrationCardProps) {
  const generated = useId();
  const id = titleId ?? generated;
  if (variant === 'step')
    return (
      <form {...props} ref={ref} className={`registration-form ${className}`}>
        {beforeTitle}
        <h2 id={id} className="registration-step-title" tabIndex={-1}>
          {title}
        </h2>
        <p className="registration-step-intro">{description}</p>
        {children}
      </form>
    );
  if (variant === 'summary')
    return (
      <aside
        className={`registration-summary ${className}`}
        aria-label={props['aria-label']}
      >
        <h3>{title}</h3>
        {children}
      </aside>
    );
  if (variant === 'review')
    return (
      <section
        className={`registration-review-card ${className}`}
        hidden={props.hidden}
      >
        <h3>{title}</h3>
        {children}
        {action}
      </section>
    );
  return (
    <section
      className={`nb-reg-card${inset ? ' is-inset' : ''} ${className}`}
      aria-labelledby={title ? id : undefined}
    >
      {(title || action) && (
        <header>
          <div>
            {title && <h2 id={id}>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="nb-reg-card-body">{children}</div>
    </section>
  );
}
