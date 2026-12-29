import React from 'react';
export function EmptyState({
  title,
  description,
  action,
  icon,
  headingLevel = 2,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <section {...props} className={`nb-empty-state ${props.className ?? ''}`}>
      <div aria-hidden="true">{icon}</div>
      <Heading>{title}</Heading>
      {description && <p>{description}</p>}
      {action && <div>{action}</div>}
    </section>
  );
}
