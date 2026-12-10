import { useState, type ComponentProps } from 'react';
import { AppButton, BottomSheet, DetailActionBar } from '@nennbox/ui';
import { EntryActionRail, statusSteps } from './EntryActionRail.js';

type RailProps = ComponentProps<typeof EntryActionRail>;

/**
 * Phone replacement of the sidebar "Aktionen": the next step and "Weitere
 * Aktionen" sit in a bar at the bottom edge; everything else is in a sheet.
 * Choosing an action closes the sheet before its confirmation dialog opens.
 */
export function EntryMobileActions(props: RailProps) {
  const [open, setOpen] = useState(false);
  const { primary } = statusSteps(props.entry, props.workflow);
  const closing =
    <Args extends unknown[]>(handler: ((...args: Args) => void) | undefined) =>
    (...args: Args) => {
      setOpen(false);
      handler?.(...args);
    };
  return (
    <>
      <DetailActionBar label="Aktionen">
        {primary && (
          <AppButton
            tone="primary"
            disabled={props.busy}
            onClick={() => props.onStatus(primary)}
          >
            {primary.label}
          </AppButton>
        )}
        <AppButton
          tone="secondary"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Weitere Aktionen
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
          hidePrimary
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
