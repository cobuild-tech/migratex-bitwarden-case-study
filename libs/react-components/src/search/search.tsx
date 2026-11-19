import { KeyboardEvent, Ref, useEffect, useImperativeHandle, useRef, useState } from "react";

import { isBrowserSafariApi } from "@bitwarden/platform";
import { useI18n } from "@bitwarden/react-core";

import { fieldContainerClasses, FieldContainerSize } from "../form-field/field-container";
import { Icon } from "../icon/icon";
import { IconButton } from "../icon-button/icon-button";
import { Kbd } from "../kbd/kbd";
import { cx } from "../shared/cx";

let nextId = 0;

/**
 * `injectObscuredByDialog`: true when a dialog other than the one holding `el` is on top. The CDK
 * dialog stack isn't reachable from React, so this reads the overlay DOM: the last
 * `cdk-dialog-container` is the top dialog.
 */
function obscuredByDialog(el: HTMLElement | null): boolean {
  const dialogs = document.querySelectorAll(".cdk-dialog-container");
  const top = dialogs[dialogs.length - 1];
  return top != null && !(el != null && top.contains(el));
}

function hasModifierKey(event: KeyboardEvent): boolean {
  return event.altKey || event.shiftKey || event.ctrlKey || event.metaKey;
}

export type SearchHandle = {
  /** `FocusableElement.getFocusTarget()` */
  getFocusTarget(): HTMLInputElement | null;
  value: string | undefined;
};

export type SearchProps = {
  /** The search text. Uncontrolled when omitted. */
  value?: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
  autocomplete?: string;
  size?: FieldContainerSize;
  /** Enables the ⌘/Ctrl+F shortcut and its hints. Esc clears the field regardless. */
  useKeyShortcuts?: boolean;
  className?: string;
  /** An `id` attribute on the `<bit-search>` host, as Angular templates set it. */
  id?: string;
  /** An `aria-label` attribute on the `<bit-search>` host. */
  "aria-label"?: string;
  ref?: Ref<SearchHandle>;
};

/**
 * `<bit-search>`. It has its own `<form role="search">`, so don't nest it in another form.
 */
export function Search({
  value,
  onChange,
  onBlur,
  disabled = false,
  placeholder,
  autocomplete,
  size = "base",
  useKeyShortcuts = false,
  className,
  id: hostId,
  "aria-label": hostAriaLabel,
  ref,
}: SearchProps) {
  const { t } = useI18n();
  const [id] = useState(() => `search-id-${nextId++}`);
  const [ownText, setOwnText] = useState<string | undefined>(undefined);
  const searchText = value ?? ownText;
  const input = useRef<HTMLInputElement>(null);
  // Use `type="text"` for Safari to improve rendering performance
  const [inputType] = useState(() => (isBrowserSafariApi() ? "text" : "search"));

  useImperativeHandle(ref, () => ({ getFocusTarget: () => input.current, value: searchText }), [
    searchText,
  ]);

  const change = (text: string) => {
    setOwnText(text);
    onChange?.(text);
  };

  const clearSearch = () => {
    change("");
    // Return focus to the search input since the reset button is about to be removed from the DOM
    input.current?.focus();
  };

  useEffect(() => {
    const handleDocumentShortcut = (event: globalThis.KeyboardEvent) => {
      if (!useKeyShortcuts || disabled || obscuredByDialog(input.current)) {
        return;
      }
      // Cmd+F (Mac) or Ctrl+F (Win/Linux) — exactly one of metaKey/ctrlKey
      if (event.key.toLowerCase() !== "f" || event.metaKey === event.ctrlKey) {
        return;
      }
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", handleDocumentShortcut);
    return () => document.removeEventListener("keydown", handleDocumentShortcut);
  }, [useKeyShortcuts, disabled]);

  // Safari uses type="text", losing the native clear. Stopping propagation keeps Escape one
  // action: an enclosing overlay only closes on a second press, once there's nothing left to clear.
  const handleInputKeydown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Escape" || hasModifierKey(event) || !searchText) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    clearSearch();
  };

  return (
    <bit-search className={className} id={hostId} aria-label={hostAriaLabel}>
      <form
        {...{ bitfieldcontainer: "" }}
        noValidate
        role="search"
        onKeyDown={handleInputKeydown}
        onSubmit={(e) => e.preventDefault()}
        onReset={(e) => e.preventDefault()}
        className={cx(
          fieldContainerClasses({ size }),
          "tw-relative tw-items-center tw-w-full [&_input]:tw-h-full tw-ps-3 tw-pe-1",
        )}
      >
        <label className="tw-sr-only" htmlFor={id}>
          {t("search")}
        </label>
        <Icon name="bwi-search" />
        <input
          ref={input}
          type={inputType}
          id={id}
          placeholder={placeholder ?? t("search")}
          className="tw-block tw-size-full tw-bg-transparent tw-text-fg-heading tw-placeholder-fg-body-subtle tw-border-none focus:tw-outline-none [&:disabled]:tw-bg-bg-inactive [&:disabled]:!tw-placeholder-fg-inactive [&:disabled]:!tw-text-fg-inactive tw-ps-2 tw-pe-1"
          name="searchText"
          value={searchText ?? ""}
          onChange={(e) => change(e.target.value)}
          disabled={disabled}
          autoComplete={autocomplete}
          onBlur={() => onBlur?.()}
          aria-keyshortcuts={useKeyShortcuts && !disabled ? "Control+f Meta+f" : undefined}
        />
        {useKeyShortcuts && !disabled && !searchText && (
          <span
            className="tw-flex tw-items-center tw-pe-1 tw-shrink-0 tw-select-none group-has-[:focus]/form-field:tw-hidden"
            aria-hidden="true"
          >
            <Kbd keys={["modifier", "F"]} />
          </span>
        )}
        {useKeyShortcuts && searchText && (
          <span
            className="tw-hidden tw-items-center tw-pe-1 tw-shrink-0 tw-select-none group-has-[:focus]/form-field:tw-flex"
            aria-hidden="true"
          >
            <Kbd keys={["Esc"]} />
          </span>
        )}
        {searchText && (
          <IconButton
            {...{ bitsuffix: "" }}
            icon="bwi-clear"
            size="small"
            type="reset"
            label={t("resetSearch")}
            tooltip={t("clearSearchTooltip")}
            onClick={clearSearch}
          />
        )}
      </form>
    </bit-search>
  );
}
