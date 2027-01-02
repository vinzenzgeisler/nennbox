import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSheetSwipe } from '../bottom-sheet/useSheetSwipe.js';

/**
 * Native top-layer modal: browser focus trap, Escape and zoom remain intact.
 * The dialog itself takes the initial focus, so a touch opening shows no ring
 * on the close button; Tab reaches it with the keyboard ring. Swiping down
 * closes (same gesture as the bottom sheet, #489).
 */
export function ImageLightbox({
  src,
  alt,
  className,
  locale = 'de',
}: {
  src: string;
  alt: string;
  className?: string;
  locale?: 'de' | 'en';
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  const swipe = useSheetSwipe(dialog, close);
  // Pointer capture of the swipe retargets clicks to the dialog: remember where the press began.
  const pressedOnDialog = useRef(true);
  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    modal?.showModal();
    // showModal focuses the first button; a touch opening must not show a ring.
    modal?.focus({ preventScroll: true });
    return () => {
      modal?.close();
      trigger.current?.focus();
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={['nb-image-lightbox-trigger', className]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="dialog"
        aria-label={
          alt + ' · ' + (locale === 'en' ? 'Enlarge image' : 'Bild vergrößern')
        }
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <img src={src} alt={alt} />
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="nb-image-lightbox"
            tabIndex={-1}
            {...swipe}
            onPointerDown={(event) => {
              pressedOnDialog.current = event.target === event.currentTarget;
              swipe.onPointerDown(event);
            }}
            aria-label={alt}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
            onClose={close}
            onClick={(event) => {
              event.stopPropagation();
              const onBackdrop = pressedOnDialog.current;
              pressedOnDialog.current = true;
              if (event.target === event.currentTarget && onBackdrop) close();
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Tab') {
                event.preventDefault();
                event.currentTarget.querySelector('button')?.focus();
              }
            }}
          >
            <button
              type="button"
              className="nb-image-lightbox-close"
              aria-label={locale === 'en' ? 'Close' : 'Schließen'}
              onClick={close}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <img src={src} alt={alt} />
          </dialog>,
          document.body,
        )}
    </>
  );
}
