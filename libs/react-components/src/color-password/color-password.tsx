import { ClipboardEvent, useRef } from "react";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { useI18n, useService } from "@bitwarden/react-core";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

type CharacterType = "letter" | "emoji" | "special" | "number";

const characterStyles: Record<CharacterType, string[]> = {
  emoji: [],
  letter: ["tw-text-main"],
  special: ["tw-text-danger"],
  number: ["tw-text-primary-600"],
};

function getCharacterType(character: string): CharacterType {
  if (character.match(Utils.regexpEmojiPresentation)) {
    return "emoji";
  }

  if (character.match(/\d/)) {
    return "number";
  }

  const specials = ["&", "<", ">", " "];
  if (specials.includes(character) || character.match(/[^\w ]/)) {
    return "special";
  }

  return "letter";
}

function getCharacterClass(character: string, showCount: boolean): string[] {
  const charClass = characterStyles[getCharacterType(character)];

  if (showCount) {
    return charClass.concat([
      "tw-inline-flex",
      "tw-flex-col",
      "tw-items-center",
      "tw-w-7",
      "tw-py-1",
      "odd:tw-bg-secondary-100",
      "even:tw-bg-background",
    ]);
  }

  return charClass;
}

export type ColorPasswordProps = HostAttributes & {
  password?: string;
  showCount?: boolean;
  className?: string;
};

/**
 * `<bit-color-password>`: letters in the main color, numbers in primary, specials in danger.
 * Copying a selection copies only the password characters, without the position numbers.
 */
export function ColorPassword({
  password = "",
  showCount = false,
  className,
  ...rest
}: ColorPasswordProps) {
  const { t } = useI18n();
  const platformUtilsService = useService(PlatformUtilsService);
  const host = useRef<HTMLElement>(null);

  // Convert to an array to handle cases that strings have special characters, i.e.: emoji.
  const passwordCharArray = Array.from(password ?? "");

  // Comma-separate the characters so screen readers announce each one individually. Literal
  // spaces become a localized "space" token, since screen readers drop bare whitespace.
  const accessiblePassword = passwordCharArray.map((char) =>
    char === " " ? t("passwordAnnounceSpace") : char,
  );

  const onCopy = (event: ClipboardEvent<HTMLElement>) => {
    event.preventDefault();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return;
    }

    const spanElements: Element[] = Array.from(
      host.current?.querySelectorAll("span[data-password-character]") ?? [],
    );
    let copiedText = "";

    spanElements.forEach((span, index) => {
      if (selection.containsNode(span, true)) {
        copiedText += passwordCharArray[index];
      }
    });

    if (copiedText) {
      platformUtilsService.copyToClipboard(copiedText);
    }
  };

  return (
    <bit-color-password
      {...rest}
      ref={host}
      onCopy={onCopy}
      className={cx(className, "tw-min-w-0 tw-whitespace-pre-wrap tw-break-words")}
    >
      {passwordCharArray.map((character, i) => (
        <span
          key={i}
          className={cx(getCharacterClass(character, showCount), "tw-font-mono")}
          data-password-character=""
          aria-hidden={showCount ? undefined : "true"}
        >
          <span>{character}</span>
          {showCount && (
            <span className="tw-whitespace-nowrap tw-text-xs tw-leading-5 tw-text-main">
              {i + 1}
            </span>
          )}
        </span>
      ))}
      {!showCount && (
        <span className="tw-sr-only" data-password-accessible="">
          {accessiblePassword.map((char, i) => (
            <code key={i}>{char}</code>
          ))}
        </span>
      )}
    </bit-color-password>
  );
}
