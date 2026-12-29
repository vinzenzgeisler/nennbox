import { ErrorBoundary, ErrorPage, AppButton } from '@nennbox/ui';
import type { AppShellProps } from './app-shell-props.js';
import type { View } from './navigationRegistry.js';
type Props = {
  children: AppShellProps['children'];
  view: View;
  navigate: (id: string) => void;
};
function Content({ children, view, navigate }: Props) {
  return (
    <>{typeof children === 'function' ? children(view, navigate) : children}</>
  );
}
export function ShellContent(props: Props) {
  return (
    <ErrorBoundary
      key={props.view}
      fallback={
        <ErrorPage
          code="500"
          title="Das hat nicht geklappt"
          description="Ein technischer Fehler ist aufgetreten. Bitte lade die Ansicht erneut. Bereits gespeicherte Daten wurden dadurch nicht gelöscht."
          action={
            <AppButton onClick={() => window.location.reload()}>
              Erneut versuchen
            </AppButton>
          }
        />
      }
    >
      <Content {...props} />
    </ErrorBoundary>
  );
}
