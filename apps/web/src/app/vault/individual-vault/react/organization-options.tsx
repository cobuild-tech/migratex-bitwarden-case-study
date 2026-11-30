import { useMemo } from "react";
import { combineLatest, firstValueFrom, map, Observable, of, switchMap } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserResetPasswordEnrollmentRequest,
} from "@bitwarden/admin-console/common";
import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService as AngularDialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ToastService as AngularToastService } from "@bitwarden/components/toast/toast.service";
import { KeyService } from "@bitwarden/key-management";
import {
  DialogService,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
  ToastService,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useIsActive,
  useNavigate,
  useObservable,
  useService,
} from "@bitwarden/react-core";
import {
  ALL_ITEMS_SCOPE,
  vaultScopeCommands,
  VaultScopeType,
} from "@bitwarden/vault/models/vault-scope";
import { VAULT_BASE_ROUTE } from "@bitwarden/vault/routing/vault-base-route";

import { OrganizationUserResetPasswordService } from "../../../admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { EnrollMasterPasswordReset } from "../../../admin-console/organizations/users/enroll-master-password-reset.component";
import { LinkSsoService } from "../../../auth/core/services/link-sso.service";

import {
  hasOrganizationOptions,
  OrganizationMenuState,
  organizationMenuState,
} from "./vault-filter-data";

const VAULT_BASE_ROUTE_TOKEN = VAULT_BASE_ROUTE as unknown as ServiceToken<string>;

export type OrganizationOptionsProps =
  /** The vault side nav: looks the organization up by id. */
  | { organizationId: OrganizationId | undefined; organization?: never }
  /**
   * The legacy vault filter: the organization node itself (Angular's `OptionsInput`).
   * TODO: remove with the VFO1Foundation flag.
   */
  | { organization: Organization | undefined; organizationId?: never };

/**
 * React `OrganizationOptionsComponent`: account recovery enrollment, SSO linking, and leaving the
 * organization. Renders nothing while loading, once the user is no longer a member, or when no
 * option applies.
 */
export function OrganizationOptions(props: OrganizationOptionsProps) {
  const legacyFilter = "organization" in props && props.organization !== undefined;
  const state = useOrganizationMenuState(props);
  if (!hasOrganizationOptions(state)) {
    return null;
  }
  return <OrganizationOptionsMenu state={state!} legacyFilter={legacyFilter} />;
}

function useOrganizationMenuState(
  props: OrganizationOptionsProps,
): OrganizationMenuState | undefined {
  const accountService = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const policyService = useService(PolicyService);
  const decryptionService = useService(UserDecryptionOptionsServiceAbstraction);
  const legacyOrganization = props.organization;
  const organizationId = props.organizationId;
  const legacy = "organization" in props;

  const state$ = useMemo(() => {
    const userId$ = accountService.activeAccount$.pipe(getUserId);
    const organizations$ = userId$.pipe(
      switchMap((userId) => organizationService.organizations$(userId)),
    );
    const organization$: Observable<Organization | undefined> = legacy
      ? of(legacyOrganization)
      : organizations$.pipe(map((orgs) => orgs.find((o) => o.id === organizationId)));
    return combineLatest([
      organization$,
      userId$.pipe(switchMap((userId) => policyService.policies$(userId))),
      userId$.pipe(switchMap((userId) => decryptionService.userDecryptionOptionsById$(userId))),
      organizations$.pipe(map((orgs) => orgs.find((o) => o.userIsClaimedByOrganization === true))),
    ]).pipe(
      map(([organization, policies, decryptionOptions, managingOrg]) =>
        organizationMenuState(organization, policies, decryptionOptions, managingOrg),
      ),
    );
  }, [
    accountService,
    organizationService,
    policyService,
    decryptionService,
    legacy,
    legacyOrganization,
    organizationId,
  ]);
  return useObservable(state$, undefined);
}

function OrganizationOptionsMenu({
  state,
  legacyFilter,
}: {
  state: OrganizationMenuState;
  legacyFilter: boolean;
}) {
  const { t } = useI18n();
  const actions = useOrganizationActions(state.organization);
  const org = state.organization;

  const menu = (
    <Menu>
      <div className="tw-flex tw-min-w-[200px] tw-max-w-[300px] tw-flex-col">
        {state.allowEnrollmentChanges &&
          (org.resetPasswordEnrolled ? (
            <MenuItem
              id={`organization-options_button_withdraw-account-recovery-${org.id}`}
              start={<Icon name="bwi-undo" fixedWidth />}
              onClick={(): void => void actions.toggleResetPasswordEnrollment()}
            >
              {t("withdrawAccountRecovery")}
            </MenuItem>
          ) : (
            <MenuItem
              id={`organization-options_button_enroll-account-recovery-${org.id}`}
              start={<Icon name="bwi-key" fixedWidth />}
              onClick={(): void => void actions.toggleResetPasswordEnrollment()}
            >
              {t("enrollAccountRecovery")}
            </MenuItem>
          ))}
        {state.showSso &&
          (org.ssoBound ? (
            <MenuItem
              id={`organization-options_button_unlink-sso-${org.id}`}
              start={<Icon name="bwi-minus-circle" fixedWidth />}
              onClick={(): void => void actions.unlinkSso()}
            >
              {t("unlinkSso")}
            </MenuItem>
          ) : (
            <MenuItem
              id={`organization-options_button_link-sso-${org.id}`}
              start={<Icon name="bwi-plus-circle" fixedWidth />}
              onClick={(): void => void actions.linkSso()}
            >
              {t("linkSso")}
            </MenuItem>
          ))}
        {state.showLeave && (
          <MenuItem
            id={`organization-options_button_leave-${org.id}`}
            variant="danger"
            start={<Icon name="bwi-sign-out" fixedWidth />}
            onClick={(): void => void actions.leave()}
          >
            {t("leave")}
          </MenuItem>
        )}
      </div>
    </Menu>
  );

  return (
    <MenuTrigger menu={menu}>
      {legacyFilter ? (
        <button
          type="button"
          id={`organization-options_button_menu-${org.id}`}

          className="filter-options-icon"
          aria-label={t("organizationOptionsMenu")}
        >
          <i className="bwi bwi-ellipsis-v" aria-hidden="true" />
        </button>
      ) : (
        <IconButton
          id={`organization-options_button_menu-${org.id}`}
          icon="bwi-ellipsis-h"
          buttonType="side-nav"
          size="xsmall"
          label={t("vaultOptions")}
        />
      )}
    </MenuTrigger>
  );
}

type OrganizationActions = Record<
  "linkSso" | "unlinkSso" | "leave" | "toggleResetPasswordEnrollment",
  () => Promise<void>
>;

function useOrganizationActions(org: Organization): OrganizationActions {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const services = {
    angularDialogs: useService(AngularDialogService),
    angularToast: useService(AngularToastService),
    i18n: useService(I18nService),
    api: useService(ApiService),
    sync: useService(SyncService),
    log: useService(LogService),
    validation: useService(ValidationService),
    organizationApi: useService(OrganizationApiServiceAbstraction),
    organizationUserApi: useService(OrganizationUserApiService),
    resetPassword: useService(OrganizationUserResetPasswordService),
    userVerification: useService(UserVerificationService),
    key: useService(KeyService),
    account: useService(AccountService),
    linkSso: useService(LinkSsoService),
    ssoLogin: useService(SsoLoginServiceAbstraction),
  };
  const basePath = useService(VAULT_BASE_ROUTE_TOKEN);
  // `vaultScopeGuard` only runs on navigation, so it can't move the user off a vault they left.
  const viewingOrganization = useIsActive(
    vaultScopeCommands({ type: VaultScopeType.Organization, organizationId: org.id }, basePath),
  );

  const success = (key: string) =>
    toast.showToast({ variant: "success", title: null as never, message: t(key) });

  /** The menu closes before these calls settle, so errors surface as a toast. */
  const handleApiError = (e: unknown) => {
    services.log.error(e);
    services.validation.showError(e);
  };

  const removeUserFromSsoRequiredCacheIfPresent = async () => {
    const activeAccount = await firstValueFrom(services.account.activeAccount$);
    if (!activeAccount) {
      services.log.error("Active account not found.");
      return;
    }
    await services.ssoLogin.removeFromSsoRequiredCacheIfPresent(
      activeAccount.email,
      activeAccount.id,
    );
  };

  const confirm = (key: string) =>
    dialogs.openSimpleDialog({ title: org.name, content: { key }, type: "warning" });

  return {
    linkSso: async () => {
      try {
        await services.linkSso.linkSso(org.identifier);
      } catch (e) {
        services.log.error(e);
        toast.showToast({ variant: "error", title: null as never, message: t("errorOccurred") });
      }
    },
    unlinkSso: async () => {
      if (!(await confirm("unlinkSsoConfirmation"))) {
        return;
      }
      try {
        await services.api.deleteSsoUser(org.id);
        await services.sync.fullSync(true);
        success("unlinkedSso");
        await removeUserFromSsoRequiredCacheIfPresent();
      } catch (e) {
        handleApiError(e);
      }
    },
    leave: async () => {
      if (!(await confirm("leaveOrganizationConfirmation"))) {
        return;
      }
      try {
        await services.organizationApi.leave(org.id);
        success("leftOrganization");
        await removeUserFromSsoRequiredCacheIfPresent();
        if (viewingOrganization) {
          await navigate(vaultScopeCommands(ALL_ITEMS_SCOPE, basePath));
        }
      } catch (e) {
        handleApiError(e);
      }
    },
    toggleResetPasswordEnrollment: async () => {
      if (!org.resetPasswordEnrolled) {
        // The enrollment dialog is still Angular.
        await EnrollMasterPasswordReset.open(
          services.angularDialogs,
          { organization: org },
          services.resetPassword,
          services.organizationUserApi,
          services.i18n,
          services.sync,
          services.log,
          services.userVerification,
          services.angularToast,
          services.key,
          services.account,
          services.organizationApi,
        );
        return;
      }
      const request = new OrganizationUserResetPasswordEnrollmentRequest();
      request.masterPasswordHash = "ignored";
      request.resetPasswordKey = "";
      try {
        await services.organizationUserApi.putOrganizationUserResetPasswordEnrollment(
          org.id,
          org.userId,
          request,
        );
        success("withdrawPasswordResetSuccess");
        await services.sync.fullSync(true);
      } catch (e) {
        handleApiError(e);
      }
    },
  };
}
