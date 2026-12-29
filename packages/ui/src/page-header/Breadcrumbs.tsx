import type { MouseEvent, ReactNode } from 'react';
export function Breadcrumbs({
  label,
  leading,
  items,
  className = '',
}: {
  label: string;
  leading?: ReactNode;
  items: Array<{
    label: string;
    href: string;
    onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  }>;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={'nb-app-breadcrumb ' + className}>
      <ol className="nb-breadcrumb-list">
        {leading && <li>{leading}</li>}
        {items.map((item, index) => (
          <li key={item.href + index}>
            {index === items.length - 1 ? (
              <span aria-current="page">{item.label}</span>
            ) : (
              <a
                href={item.href}
                onClick={(event) => {
                  if (
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey &&
                    event.button === 0
                  )
                    item.onClick(event);
                }}
              >
                {item.label}
              </a>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
