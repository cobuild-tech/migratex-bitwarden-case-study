import { CSSProperties, MouseEvent, useMemo, useState } from "react";
import { combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { buildCipherIcon, CipherIconDetails } from "@bitwarden/common/vault/icon/build-cipher-icon";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { ChipAction, cx, IconButton } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

/** `IconComponent.iconStyle`. */
export function vaultIconStyle(coloredIcon: boolean, size?: number): CSSProperties {
  if (coloredIcon) {
    return { width: "36px", height: "36px" };
  }
  return size ? { width: `${size}px`, height: `${size}px` } : {};
}

export type VaultIconProps = { cipher: CipherViewLike; coloredIcon?: boolean; size?: number };

/** React port of `app-vault-icon` (`@bitwarden/angular` `IconComponent`). */
export function VaultIcon({ cipher, coloredIcon = false, size }: VaultIconProps) {
  const environmentService = useService(EnvironmentService);
  const domainSettingsService = useService(DomainSettingsService);
  const configService = useService(ConfigService);

  const settings$ = useMemo(
    () =>
      combineLatest([
        environmentService.environment$.pipe(map((e) => e.getIconsUrl())),
        domainSettingsService.showFavicons$.pipe(distinctUntilChanged()),
        configService.getFeatureFlag$(FeatureFlag.PM32009NewItemTypes),
      ]).pipe(
        map(([iconsUrl, showFavicon, newItemTypes]) => ({ iconsUrl, showFavicon, newItemTypes })),
        // Safe default to avoid flickering icons.
        startWith({ iconsUrl: null as string | null, showFavicon: false, newItemTypes: false }),
      ),
    [environmentService, domainSettingsService, configService],
  );
  const settings = useObservable(settings$, null);
  const data: CipherIconDetails | null = settings
    ? buildCipherIcon(settings.iconsUrl, cipher, settings.showFavicon, settings.newItemTypes)
    : null;

  // Reset the loaded state whenever the image changes, so no empty icon shows.
  const [loaded, setLoaded] = useState<{ image: string | undefined; ok: boolean }>({
    image: undefined,
    ok: false,
  });
  const imageLoaded = loaded.image === data?.image && loaded.ok;

  const style = vaultIconStyle(coloredIcon, size);
  return (
    <div
      className="tw-flex tw-justify-center tw-items-center"
      style={style}
      aria-hidden="true"
      data-testid="vault-icon"
    >
      {data && (
        <>
          {data.imageEnabled && data.image && (
            <img
              src={data.image}
              className={cx(
                "tw-rounded-md",
                !imageLoaded && "tw-invisible tw-absolute",
                !coloredIcon && "tw-size-6",
              )}
              alt=""
              decoding="async"
              loading="lazy"
              style={style}
              onLoad={() => setLoaded({ image: data.image, ok: true })}
              onError={() => setLoaded({ image: data.image, ok: false })}
            />
          )}
          {(!data.imageEnabled || !data.image || !imageLoaded) && (
            <div
              className={cx(
                coloredIcon && "tw-flex tw-items-center tw-justify-center",
                data.icon?.startsWith("bwi-") &&
                  coloredIcon &&
                  "tw-bg-illustration-bg-primary tw-rounded-full",
              )}
              style={style}
            >
              <i
                className={`tw-text-muted bwi bwi-lg ${data.icon ?? ""}`}
                style={{
                  color: coloredIcon ? "rgb(var(--color-illustration-outline))" : undefined,
                  width: data.icon?.startsWith("credit-card") && coloredIcon ? "36px" : undefined,
                  height: data.icon?.startsWith("credit-card") && coloredIcon ? "30px" : undefined,
                  fontSize: size ? `${size}px` : undefined,
                }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** `*appNotPremium`: true without an active account, else while the user has no premium. */
export function useNotPremium(): boolean {
  const accountService = useService(AccountService);
  const billing = useService(BillingAccountProfileStateService);
  const notPremium$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        switchMap((account) =>
          account
            ? billing.hasPremiumFromAnySource$(account.id).pipe(map((premium) => !premium))
            : of(true),
        ),
      ),
    [accountService, billing],
  );
  return useObservable(notPremium$, false);
}

/** React port of `app-premium-badge`. Hidden for premium users. */
export function PremiumBadge({
  organizationId,
  iconOnly = false,
}: {
  organizationId?: string;
  iconOnly?: boolean;
}) {
  const { t } = useI18n();
  const prompt = useService(PremiumUpgradePromptService);
  const notPremium = useNotPremium();
  if (!notPremium) {
    return null;
  }
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    void prompt.promptForPremium(organizationId);
  };
  return iconOnly ? (
    <IconButton
      type="button"
      buttonType="side-nav"
      size="xsmall"
      icon="bwi-premium"
      label={t("upgradeToPremium")}
      onClick={onClick}
    />
  ) : (
    <ChipAction
      type="button"
      startIcon="bwi-premium"
      variant="accent-primary"
      label={t("upgrade")}
      onClick={onClick}
    />
  );
}
