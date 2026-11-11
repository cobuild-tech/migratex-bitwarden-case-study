import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { EventCollectionService } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { ViewPasswordHistoryService } from "@bitwarden/common/vault/abstractions/view-password-history.service";
import { ToastService } from "@bitwarden/react-components";

import { CopyCipherFieldService } from "../services/copy-cipher-field.service";

/** Test-only: the services every cipher-view section may read, with overridable fakes. */
export function cipherViewTestServices(
  overrides: {
    collect?: jest.Mock;
    premium$?: BehaviorSubject<boolean>;
    vfo1$?: BehaviorSubject<boolean>;
    activeAccount$?: BehaviorSubject<Account | null>;
  } = {},
) {
  const collect = overrides.collect ?? jest.fn().mockResolvedValue(undefined);
  const premium$ = overrides.premium$ ?? new BehaviorSubject(true);
  const vfo1$ = overrides.vfo1$ ?? new BehaviorSubject(false);
  const activeAccount$ =
    overrides.activeAccount$ ?? new BehaviorSubject<Account | null>({ id: "user-id" } as Account);
  const config = {
    getFeatureFlag$: (flag: FeatureFlag) =>
      flag === FeatureFlag.VFO1Foundation ? vfo1$ : of(false),
  };
  const services: Array<[unknown, unknown]> = [
    [EventCollectionService, { collect }],
    [ToastService, { showToast: jest.fn() }],
    [ConfigService, config],
    [EnvironmentService, { environment$: of({ getIconsUrl: () => "https://icons.example.com" }) }],
    [DomainSettingsService, { showFavicons$: of(false) }],
    [AccountService, { activeAccount$ }],
    [BillingAccountProfileStateService, { hasPremiumFromAnySource$: () => premium$ }],
    [PremiumUpgradePromptService, { promptForPremium: jest.fn() }],
    [TotpService, { getCode$: () => of({ code: "123456", period: 30 }) }],
    [
      CopyCipherFieldService,
      { copy: jest.fn().mockResolvedValue(true), totpAllowed: jest.fn().mockResolvedValue(true) },
    ],
    [CipherService, mock<CipherService>()],
    [ViewPasswordHistoryService, { viewPasswordHistory: jest.fn() }],
  ];
  return { services, collect, premium$, vfo1$, activeAccount$ };
}
