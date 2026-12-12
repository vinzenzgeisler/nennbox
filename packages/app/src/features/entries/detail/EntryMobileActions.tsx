import type { ComponentProps } from 'react';
import { AppButton, BottomSheet, DetailActionBar } from '@nennbox/ui';
import { EntryActionRail, statusSteps } from './EntryActionRail.js';
import { useActionsSheet } from './EntryActionsSheetState.js';

type RailProps = ComponentProps<typeof EntryActionRail>;

/**
 * Phone replacement of the sidebar "Aktionen" (#316): one context-dependent
 * main action plus "Aktionen" sit in a bar at the bottom edge, in place of the
 * floating navigation. The main action is "Unterlagen anfordern" while
 * documents are missing (`requestDocuments`), otherwise the next status step,
 * otherwise none. Everything else is in the sheet; choosing an action closes
 * the sheet before its confirmation dialog opens.
 */
export function EntryMobileActions({
  requestDocuments,
  ...props
}: RailProps & { requestDocuments?: (() => void) | undefined }) {
  const [open, setOpen] = useActionsSheet();
  const { primary } = statusSteps(props.entry, props.workflow);
  const closing =
    <Args extends unknown[]>(handler: ((...args: Args) => void) | undefined) =>
    (...args: Args) => {
      setOpen(false);
      handler?.(...args);
    };
  return (
    <>
      <DetailActionBar label="Aktionen" edge>
        {requestDocuments ? (
          <AppButton
            tone="primary"
            disabled={props.busy}
            onClick={requestDocuments}
          >
            Unterlagen anfordern
          </AppButton>
        ) : (
          primary && (
            <AppButton
              tone="primary"
              disabled={props.busy}
              onClick={() => props.onStatus(primary)}
            >
              {primary.label}
            </AppButton>
          )
        )}
        <AppButton
          tone="secondary"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Aktionen
        </AppButton>
      </DetailActionBar>
      <BottomSheet
        open={open}
        title="Aktionen"
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
      >
        <EntryActionRail
          {...props}
          hidePrimary={!requestDocuments}
          onStatus={closing(props.onStatus)}
          onVerify={closing(props.onVerify)}
          onPayment={closing(props.onPayment)}
          onDimension={closing(props.onDimension)}
          onAdminAction={closing(props.onAdminAction)}
          onPassenger={closing(props.onPassenger)}
          onMessage={props.onMessage && closing(props.onMessage)}
          onRequestDocument={
            props.onRequestDocument && closing(props.onRequestDocument)
          }
        />
      </BottomSheet>
    </>
  );
}
