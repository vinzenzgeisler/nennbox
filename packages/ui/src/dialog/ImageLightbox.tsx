import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Native top-layer modal: browser focus trap, Escape and zoom remain intact. */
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
  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    modal?.showModal();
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
            aria-label={alt}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
            onClose={close}
            onClick={(event) => {
              event.stopPropagation();
              if (event.target === event.currentTarget) close();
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
              autoFocus
            >
              ×
            </button>
            <img src={src} alt={alt} />
          </dialog>,
          document.body,
        )}
    </>
  );
}
