import { useEffect, useRef } from 'react';
import type { RegistrationModel } from './RegistrationModel.js';

/** Public form navigation deliberately has no numbered step markers. */
export function RegistrationProgress({ model }: { model: RegistrationModel }) {
  const { steps, step, locale } = model;
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const item = current.current;
    const list = item?.parentElement;
    if (!item || !list) return;
    list.scrollTo?.({
      left:
        item.offsetLeft -
        list.offsetLeft -
        (list.clientWidth - item.clientWidth) / 2,
      behavior: 'instant',
    });
  }, [step, locale, steps.length]);
  return (
    <nav
      className="registration-progress"
      aria-label={model.t.registrationSteps}
    >
      <ol>
        {steps.map((item, index) => (
          <li
            key={item.id}
            ref={index === step ? current : undefined}
            aria-current={index === step ? 'step' : undefined}
            className={index < step ? 'is-done' : undefined}
          >
            {index < step && <span aria-label={model.t.completed}>✓ </span>}
            {item.title[locale]}
          </li>
        ))}
      </ol>
      <progress
        max={steps.length}
        value={step + 1}
        aria-label={model.t.progress}
      />
    </nav>
  );
}
