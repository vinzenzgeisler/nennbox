import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RegistrationShell } from './RegistrationComponents.js';
const shell = (actions?: string) =>
  renderToStaticMarkup(
    <RegistrationShell
      brand="NENNBOX"
      steps={[]}
      currentStep=""
      surface
      actions={actions}
    >
      Inhalt
    </RegistrationShell>,
  );
it('renders no empty action dock below a state page', () => {
  expect(shell()).not.toContain('nb-reg-dock');
});
it('keeps the dock when actions are supplied', () => {
  expect(shell('Weiter')).toContain('nb-reg-dock');
});
