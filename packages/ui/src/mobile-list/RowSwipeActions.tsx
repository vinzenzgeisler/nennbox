import { useRef } from 'react';
import { Menu, MenuItem } from '../menu/Menu.js';
import type { RowSwipeProps } from './useRowGesture.js';

let clearPendingClick: (() => void) | null = null;

/** Only the compatibility click is ignored; the next physical press always wins. */
function guardCompatibilityClick() {
  clearPendingClick?.();
  const clear = () => {
    window.removeEventListener('click', swallow, true);
    window.removeEventListener('pointerdown', clear, true);
    clearPendingClick = null;
  };
  const swallow = (event: MouseEvent) => {
    if (event.detail === 0) return; // Keyboard and assistive activation stay native.
    event.preventDefault();
    event.stopPropagation();
    clear();
  };
  window.addEventListener('click', swallow, true);
  window.addEventListener('pointerdown', clear, true);
  clearPendingClick = clear;
}

export function RowSwipeActions({
  swipeRight,
  swipeLeft,
  revealed,
  close,
  menu = true,
  disabled = false,
}: RowSwipeProps & {
  revealed: 'left' | 'right' | null;
  close: () => void;
  menu?: boolean;
  /** During finger tracking the action is only a visual preview. */
  disabled?: boolean;
}) {
  const touch = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const action =
    revealed === 'right'
      ? swipeRight
      : revealed === 'left'
        ? swipeLeft
        : undefined;
  const invoke = (callback: () => void) => {
    close();
    callback();
  };
  return (
    <>
      {action && (
        <button
          type="button"
          className="nb-mrow-swipe-action"
          disabled={disabled}
          onPointerDown={(event) => {
            touch.current =
              event.pointerType === 'touch' && event.isPrimary !== false
                ? {
                    id: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    moved: false,
                  }
                : null;
          }}
          onPointerMove={(event) => {
            const press = touch.current;
            if (
              press?.id === event.pointerId &&
              Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10
            )
              press.moved = true;
          }}
          onPointerCancel={() => {
            touch.current = null;
          }}
          onLostPointerCapture={() => {
            touch.current = null;
          }}
          onPointerUp={(event) => {
            const press = touch.current;
            touch.current = null;
            if (disabled || !press || press.id !== event.pointerId) return;
            // A touch release can arrive without a browser-synthesized click after a swipe.
            guardCompatibilityClick();
            const box = event.currentTarget.getBoundingClientRect();
            if (
              !press.moved &&
              event.clientX >= box.left &&
              event.clientX <= box.right &&
              event.clientY >= box.top &&
              event.clientY <= box.bottom
            )
              invoke(action.onAction);
          }}
          onClick={() => {
            if (!disabled) invoke(action.onAction);
          }}
        >
          {action.label}
        </button>
      )}
      {menu && (swipeRight || swipeLeft) && (
        <span className="nb-mrow-tools" onClickCapture={close}>
          <Menu label="Weitere Aktionen">
            {[swipeRight, swipeLeft].map(
              (item, index) =>
                item && (
                  <MenuItem key={index} onClick={() => invoke(item.onAction)}>
                    {item.label}
                  </MenuItem>
                ),
            )}
          </Menu>
        </span>
      )}
    </>
  );
}
