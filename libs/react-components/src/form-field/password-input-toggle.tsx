import { useLayoutEffect, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { IconButton, IconButtonProps } from "../icon-button/icon-button";

import { useFormField } from "./form-field-context";

export type PasswordInputToggleProps = Omit<IconButtonProps, "icon" | "label"> & {
  /** Whether the password is shown. Uncontrolled when omitted. */
  toggled?: boolean;
  onToggledChange?: (toggled: boolean) => void;
};

/**
 * `button[bitIconButton][bitPasswordInputToggle]`: shows or hides the password in the surrounding
 * `FormField` by switching its input between `type="password"` and `type="text"`. Put it in the
 * field's `suffix`.
 */
export function PasswordInputToggle({
  toggled: toggledProp,
  onToggledChange,
  onClick,
  // Every Angular `bitPasswordInputToggle` is a `type="button"`; a visibility toggle inside a
  // form must never submit it.
  type = "button",
  ...rest
}: PasswordInputToggleProps) {
  const { t } = useI18n();
  const field = useFormField();
  // ngAfterContentInit: start from the input's own type, unless `toggled` is bound.
  const [ownToggled, setOwnToggled] = useState<boolean | undefined>(undefined);
  const initial = field?.inputType != null ? field.inputType !== "password" : false;
  const toggled = toggledProp ?? ownToggled ?? initial;

  const setOverrides = field?.setOverrides;
  const hasType = field?.inputType != null;
  useLayoutEffect(() => {
    if (!hasType) {
      return;
    }
    setOverrides?.(toggled ? "text" : "password", toggled ? false : undefined);
  }, [setOverrides, hasType, toggled]);

  return (
    <IconButton
      {...rest}
      type={type}
      icon={toggled ? "bwi-eye-slash" : "bwi-eye"}
      title={t("toggleVisibility")}
      aria-label={t("toggleVisibility")}
      aria-pressed={toggled ? "true" : "false"}
      {...{ bitpasswordinputtoggle: "" }}
      onClick={(event) => {
        onClick?.(event);
        const next = !toggled;
        setOwnToggled(next);
        onToggledChange?.(next);
      }}
    />
  );
}

/** Renders an `IconButton`, so `FormField` treats it as one in `prefix`/`suffix`. */
PasswordInputToggle.rendersIconButton = true;
