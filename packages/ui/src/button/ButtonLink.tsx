import type { AnchorHTMLAttributes } from 'react';
import type { ButtonSize } from './Button.js';

/** A navigation target that looks like `Button`; use it when the action is a real link. */
export function ButtonLink({
  variant = 'primary',
  size = 40,
  className = '',
  children,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: 'primary' | 'secondary';
  size?: ButtonSize;
}) {
  return (
    <a
      {...props}
      className={`nb-button nb-${variant} nb-size-${size} ${className}`}
    >
      {children}
    </a>
  );
}
