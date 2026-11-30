import { useMemo } from "react";
import { map } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  VaultTimeoutAction,
  VaultTimeoutSettingsService,
} from "@bitwarden/common/key-management/vault-timeout";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Avatar,
  Icon,
  Menu,
  MenuDivider,
  MenuItem,
  MenuTrigger,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useRouteHref, useService } from "@bitwarden/react-core";
import { LockService, LockSource } from "@bitwarden/unlock";

function displayName(account: { name?: string | null; email?: string | null }) {
  return account.name?.trim() || account.email || "";
}

/** React port of the header/side-nav account menu. */
export function AccountMenu({ expanded = false }: { expanded?: boolean }) {
  const { t } = useI18n();
  const href = useRouteHref();
  const accounts = useService(AccountService);
  const timeout = useService(VaultTimeoutSettingsService);
  const platform = useService(PlatformUtilsService);
  const lockService = useService(LockService);
  const logoutService = useService(LogoutService);
  const account = useObservable(accounts.activeAccount$, undefined);
  const canLock$ = useMemo(
    () =>
      timeout
        .availableVaultTimeoutActions$()
        .pipe(map((actions) => actions.includes(VaultTimeoutAction.Lock))),
    [timeout],
  );
  const canLock = useObservable(canLock$, false);
  if (!account) return null;
  const name = displayName(account);
  const avatar = <Avatar id={account.id} text={name} />;
  const menu = (
    <Menu>
      <div className="tw-flex tw-min-w-52 tw-max-w-72 tw-flex-col">
        <div className="tw-flex tw-items-center tw-px-4 tw-py-1 tw-leading-tight tw-text-muted">
          {avatar}
          <div className="tw-ml-2 tw-block tw-overflow-hidden tw-whitespace-nowrap">
            <span>{t("loggedInAs")}</span>
            <small className="tw-block tw-overflow-hidden tw-whitespace-nowrap">{name}</small>
          </div>
        </div>
        {platform.isSelfHost() && (
          <>
            <MenuDivider />
            <span className="tw-break-all tw-px-4 tw-py-1 tw-text-left tw-text-muted">
              {globalThis.location.hostname}
            </span>
          </>
        )}
        <MenuDivider />
        <MenuItem as="a" href={href("/settings/account")} start={<Icon name="bwi-user" />}>
          {t("accountSettings")}
        </MenuItem>
        <MenuItem
          as="a"
          href="https://bitwarden.com/help/"
          target="_blank"
          rel="noreferrer"
          start={<Icon name="bwi-question-circle" />}
        >
          {t("getHelp")}
        </MenuItem>
        <MenuItem
          as="a"
          href="https://bitwarden.com/download/"
          target="_blank"
          rel="noreferrer"
          start={<Icon name="bwi-download" />}
        >
          {t("getApps")}
        </MenuItem>
        <MenuDivider />
        {canLock && (
          <MenuItem
            as="button"
            start={<Icon name="bwi-lock" />}
            onClick={() => void lockService.lock(account.id, LockSource.Manual)}
          >
            {t("lockNow")}
          </MenuItem>
        )}
        <MenuItem
          as="button"
          start={<Icon name="bwi-sign-out" />}
          onClick={() => void logoutService.logout(account.id, "userInitiated")}
        >
          {t("logOut")}
        </MenuItem>
      </div>
    </Menu>
  );
  return (
    <span
      className={`tw-flex tw-w-full tw-overflow-hidden tw-gap-2 ${
        expanded ? "tw-justify-start tw-pl-1" : "tw-justify-center"
      }`}
    >
      <MenuTrigger menu={menu} menuPosition="above-start">
        <button type="button" className="tw-py-3 tw-border-0 tw-bg-transparent">
          {avatar}
        </button>
      </MenuTrigger>
      {expanded && (
        <span className="tw-flex tw-justify-center tw-flex-col tw-overflow-hidden">
          <span className="tw-truncate">{name}</span>
          <small className="tw-truncate tw-text-fg-body-subtle">{account.email}</small>
        </span>
      )}
    </span>
  );
}
