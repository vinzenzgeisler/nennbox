import React from 'react';
export function Banner({
  tone = 'info',
  title,
  children,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  variant?: 'default' | 'line';
}) {
  return (
    <aside
      {...props}
      className={`nb-banner nb-banner-${tone}${variant === 'line' ? ' nb-banner-line' : ''} ${props.className ?? ''}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {title && <strong>{title}</strong>}
      <div>{children}</div>
    </aside>
  );
}
