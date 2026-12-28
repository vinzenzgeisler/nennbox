import React, { useEffect, useState } from 'react';

export function Toast({
  children,
  action,
  onAction,
  onDismiss,
  duration = 4000,
  dismissLabel,
  variant = 'default',
}: {
  children: React.ReactNode;
  action?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  duration?: number;
  dismissLabel: string;
  /** Passive feedback is controlled by its caller; an empty live region stays mounted. */
  variant?: 'default' | 'feedback';
}) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (duration <= 0) return;
    const timer = window.setTimeout(() => {
      setVisible(false);
      onDismiss?.();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onDismiss]);
  if (!visible) return null;
  if (variant === 'feedback')
    return (
      <div
        className="registration-validation-toast"
        role="status"
        aria-atomic="true"
      >
        {children}
      </div>
    );
  return (
    <div className="nb-toast" role="status" aria-live="polite">
      {children}
      {action && (
        <button type="button" onClick={onAction}>
          {action}
        </button>
      )}
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={() => {
          setVisible(false);
          onDismiss?.();
        }}
      >
        ×
      </button>
    </div>
  );
}
