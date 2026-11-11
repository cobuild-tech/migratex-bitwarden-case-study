import { useMemo } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { Hint, ProgressBar, ProgressBarVariant } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

export type PasswordStrengthScore = 0 | 1 | 2 | 3 | 4;

/** React port of `tools-password-strength` (`PasswordStrengthV2Component`). */
export function PasswordStrength({
  password,
  showText = false,
  email,
  name,
}: {
  password: string;
  showText?: boolean;
  email?: string;
  name?: string;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const strength = useService(PasswordStrengthServiceAbstraction);
  const score = useMemo<PasswordStrengthScore | null>(() => {
    if (!password) return null;
    const result = strength.getPasswordStrength(
      password,
      email,
      name?.trim().toLowerCase().split(" "),
    );
    return result == null ? null : (result.score as PasswordStrengthScore);
  }, [password, email, name, strength]);

  const width = score == null ? 0 : (score + 1) * 20;
  let variant: ProgressBarVariant = "danger";
  let text: string | null = score != null ? t("weak") : null;
  if (score === 4) {
    variant = "success";
    text = t("strong");
  } else if (score === 3) {
    variant = "primary";
    text = t("good");
  } else if (score === 2) {
    variant = "warning";
    text = t("weak");
  }

  return (
    <div data-testid="tools-password-strength">
      <ProgressBar
        variant={variant}
        hideStartHint={!showText || !text}
        value={width}
        start={<Hint>{text}</Hint>}
      />
      <div aria-live="polite" className="tw-sr-only">
        {/* Angular passes a null score text through, leaving the `__$1__` placeholder. */}
        {i18n.t("passwordStrengthScore", text as string)}
      </div>
    </div>
  );
}
