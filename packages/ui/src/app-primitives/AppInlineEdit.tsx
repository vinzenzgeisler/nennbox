import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from 'react';
import { AppButton } from './AppPrimitives.js';
import { AppTextInput } from './AppView.js';
import { Icon } from '../icon/Icon.js';

type Outcome = { ok: true } | { ok: false; message: string };
/** In-place property editor. The owner supplies persistence and localized labels. */
export function AppInlineEdit({
  label,
  display,
  value,
  editable = true,
  busy = false,
  request = 0,
  saveLabel,
  cancelLabel,
  editLabel,
  hint,
  inputProps,
  children,
  onSave,
}: {
  label: string;
  display: ReactNode;
  value: string;
  editable?: boolean;
  busy?: boolean;
  request?: number;
  saveLabel: string;
  cancelLabel: string;
  editLabel: string;
  hint?: string | undefined;
  inputProps?: Omit<
    ComponentProps<typeof AppTextInput>,
    'label' | 'value' | 'onChange'
  >;
  children?: (value: string) => ReactNode;
  onSave: (value: string) => Promise<Outcome>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const lastRequest = useRef(0);
  const errorId = useId();
  useEffect(() => {
    if (!editable || !request || request === lastRequest.current) return;
    lastRequest.current = request;
    setDraft(value);
    setError('');
    setOpen(true);
  }, [request, editable, value]);
  useEffect(() => {
    if (!open) {
      if (restoreFocus.current)
        root.current?.querySelector('button')?.focus({ preventScroll: true });
      restoreFocus.current = false;
      return;
    }
    const input = root.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
    root.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [open]);
  useEffect(() => {
    if (error)
      root.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [error]);
  const close = () => {
    restoreFocus.current = true;
    setOpen(false);
    setError('');
  };
  const save = async () => {
    if (busy || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await onSave(draft);
      if (result.ok) close();
      else setError(result.message);
    } finally {
      setSaving(false);
    }
  };
  if (!editable) return <>{display}</>;
  return (
    <div ref={root} className="nb-app-inline-edit">
      {!open ? (
        <AppButton
          tone="ghost"
          className="nb-app-inline-edit-value"
          aria-label={editLabel}
          onClick={() => {
            setDraft(value);
            setError('');
            setOpen(true);
          }}
          disabled={busy}
        >
          <span>{display}</span>
          <Icon name="edit" />
        </AppButton>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              if (!saving && !busy) close();
            }
          }}
        >
          <div className="nb-app-inline-edit-controls">
            <AppTextInput
              {...inputProps}
              label={label}
              value={draft}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              disabled={busy || saving}
              onChange={(event) => {
                setDraft(event.target.value);
                setError('');
              }}
            />
            <AppButton
              iconOnly
              type="submit"
              aria-label={saveLabel}
              title={saveLabel}
              disabled={busy || saving}
            >
              <Icon name="check" />
            </AppButton>
            <AppButton
              iconOnly
              tone="ghost"
              aria-label={cancelLabel}
              title={cancelLabel}
              disabled={busy || saving}
              onClick={close}
            >
              <Icon name="close" />
            </AppButton>
          </div>
          {hint && <small>{hint}</small>}
          {children?.(draft)}
          {error && (
            <small
              id={errorId}
              role="alert"
              className="nb-app-inline-edit-error"
            >
              {error}
            </small>
          )}
        </form>
      )}
    </div>
  );
}
