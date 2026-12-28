import { Steps } from '@nennbox/ui';
import type { RegistrationModel } from './RegistrationModel.js';

/** Public form navigation deliberately has no numbered step markers. */
export function RegistrationProgress({ model }: { model: RegistrationModel }) {
  return (
    <Steps
      variant="progress"
      steps={model.steps.map((item) => item.title[model.locale])}
      current={model.step}
      label={model.t.registrationSteps}
      completedLabel={model.t.completed}
      progressLabel={model.t.progress}
    />
  );
}
