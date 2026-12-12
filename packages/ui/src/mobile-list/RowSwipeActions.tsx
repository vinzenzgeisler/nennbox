import { Menu, MenuItem } from '../menu/Menu.js';
import type { RowSwipeProps } from './useRowGesture.js';

export function RowSwipeActions({
  swipeRight,
  swipeLeft,
  revealed,
  close,
  menu = true,
}: RowSwipeProps & {
  revealed: 'left' | 'right' | null;
  close: () => void;
  menu?: boolean;
}) {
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
          onClick={() => invoke(action.onAction)}
        >
          {action.label}
        </button>
      )}
      {menu && (swipeRight || swipeLeft) && (
        <span className="nb-mrow-tools">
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
