import { useRef } from "react";

import { Input, useAutofocus } from "@bitwarden/react-components";

/**
 * `<input bitInput appAutofocus>`. The SM dialogs render their body hidden while `loading`, so a
 * one-shot `autoFocus` fires on a hidden input and the dialog falls back to its header.
 * `useAutofocus` keeps retrying on later renders, like the directive, so the field is focused
 * once loading ends.
 */
export function AutofocusInput(props: Parameters<typeof Input>[0]) {
  const ref = useRef<HTMLInputElement>(null);
  useAutofocus(ref);
  return <Input {...props} ref={ref} {...{ appautofocus: "" }} />;
}
