# Shared registration fields

Import from `shared/registration-fields/index.js`. Wrap public registration or
participant-edit forms in `<RegistrationFieldsProvider locale={locale}>` (`de` /
`en`, default `de`). The provider controls optional label suffixes, native
constraint messages and country names. Required labels have no suffix.

- `Field`: existing UI Field props, including `hint` / `error`.
- `SelectField`: existing UI SelectField props plus `hint?: string` / `error?: string`.
- `Checkbox`: existing UI Checkbox props plus `hint?: string` / `error?: string`.
  Pass `required` for required consents; this sets native and ARIA required.
- `CountryField`: SelectField props without children, plus `emptyLabel?: string`.
  Options use ISO alpha-2 values, DE/AT/CH first, then localized alphabetical order.

IDs are generated stably or supplied through `id`. Existing native handlers and
controlled/uncontrolled values are forwarded. External errors belong to the
caller and must be cleared when the underlying domain constraint is corrected.
All errors, including external ones, are gated until blur or a submit attempt.

Dispatch `new Event('registration-validate')` **on the form** to reveal all its
fields, including untouched ones. This does not submit or clear values. The
owner implements submit prevention and the summary. If querying rendered
`.nb-error` / `[aria-invalid="true"]` synchronously immediately after dispatch,
wrap dispatch in React DOM `flushSync`; otherwise wait for the React commit.
Native validity can always be queried synchronously.

The form receives bubbling `registration-errors-change` CustomEvents after
rendered errors change: `detail: { id: string, error: string | null }`. Null
removes the error, including on unmount. The exported event-name constants
avoid duplicated strings. Summary labels can be read from associated labels.
