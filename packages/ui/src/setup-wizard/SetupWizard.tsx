import { type ReactNode, useId } from 'react';
import { AppSection } from '../app-primitives/AppView.js';
import { SetupFormContext } from './SetupFormContext.js';

/** Shared desktop setup surface; mobile access is handled by the app. */
export function SetupWizard({
  title,
  steps,
  current,
  label,
  completedLabel,
  progressLabel,
  onSelect,
  actions,
  children,
}: {
  title: string;
  steps: readonly string[];
  current: number;
  label: string;
  completedLabel: string;
  progressLabel: string;
  onSelect?: ((index: number) => void) | undefined;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const heading = useId();
  const active = Math.max(0, Math.min(current, steps.length - 1));
  return (
    <SetupFormContext value={true}>
      <div className="nb-setup-wizard nb-app-design" aria-labelledby={heading}>
        <h1 id={heading}>{title}</h1>
        <AppSection title={title} hideTitle>
          <nav aria-label={label}>
            <ol className="nb-setup-wizard-steps">
              {steps.map((step, index) => (
                <li
                  key={step}
                  aria-current={index === active ? 'step' : undefined}
                  data-done={index < active || undefined}
                >
                  {index < active && (
                    <span
                      className="nb-setup-wizard-check"
                      role="img"
                      aria-label={completedLabel}
                    >
                      ✓
                    </span>
                  )}
                  {index < active && onSelect ? (
                    <button type="button" onClick={() => onSelect(index)}>
                      {step}
                    </button>
                  ) : (
                    <span>{step}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          <progress
            aria-label={progressLabel}
            max={steps.length}
            value={active + 1}
          />
          <div className="nb-setup-wizard-content">{children}</div>
          {actions && <div className="nb-setup-wizard-actions">{actions}</div>}
        </AppSection>
      </div>
    </SetupFormContext>
  );
}

/** Read-only device hand-off; protected actions remain the caller's responsibility. */
export function SetupDeviceHint({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="nb-setup-wizard nb-setup-device-hint nb-app-design">
      <AppSection title={title} hideTitle>
        <div className="nb-setup-wizard-content">
          <h1>{title}</h1>
          {children}
        </div>
      </AppSection>
    </div>
  );
}
