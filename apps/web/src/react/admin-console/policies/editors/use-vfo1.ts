import { useMemo } from "react";
import { useFormContext } from "react-hook-form";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { PolicyEditorValues } from "../policy-editor";

/**
 * The `vfo1I18n` pipe: translates `legacyKey`, or `vfo1Key` when the VFO1 terminology flag is on.
 */
export function useVfo1T(): (legacyKey: string, vfo1Key: string) => string {
  const { t } = useI18n();
  const config = useService(ConfigService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  return (legacyKey, vfo1Key) => t(vfo1 ? vfo1Key : legacyKey);
}

/** The drawer form's current `enabled` value. */
export function useEnabledValue(): boolean {
  const { watch } = useFormContext<PolicyEditorValues>();
  return !!watch("enabled");
}
