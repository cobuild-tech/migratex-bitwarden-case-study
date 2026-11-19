import { firstValueFrom } from "rxjs";
import { filter, map, switchMap } from "rxjs/operators";

import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { StateProvider } from "@bitwarden/common/platform/state";
import { SyncService } from "@bitwarden/common/platform/sync";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { ProviderKey } from "@bitwarden/common/types/key";
import { KeyService } from "@bitwarden/key-management";
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { Button, Card } from "@bitwarden/react-components";
import { RouteParams, useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";

import {
  ProviderAcceptLoading,
  useProviderAcceptFlow,
} from "../../../admin-console/providers/provider-accept-flow.react";

/** `providers/setup-business-unit`: creates the provider/org key relationship for an existing org. */
export function SetupBusinessUnitPage() {
  const billingNotifications = useService(BillingNotificationService);
  const encrypt = useService(EncryptService);
  const keyService = useService(KeyService);
  const legacyKeys = useService(LegacyCompatKeyService);
  const organizationBillingApi = useService(OrganizationBillingApiServiceAbstraction);
  const state = useService(StateProvider);
  const sync = useService(SyncService);
  const navigate = useNavigate();
  const { t } = useI18n();

  const process = async (query: RouteParams): Promise<boolean> => {
    const fail = async () => {
      billingNotifications.showError(t("emergencyInviteAcceptFailed"));
      return navigate("/");
    };
    const organizationId = query.organizationId;
    const token = query.token;
    if (!organizationId || !token) return fail();

    const activeUserId$ = state.activeUserId$.pipe(
      filter((userId): userId is NonNullable<typeof userId> => userId != null),
    );
    const organizationKey$ = activeUserId$.pipe(
      switchMap((userId) => keyService.orgKeys$(userId)),
      filter((keys): keys is NonNullable<typeof keys> => keys != null && organizationId in keys),
      map((keys) => keys[organizationId as OrganizationId]),
    );

    const userId = await firstValueFrom(activeUserId$);
    const [{ encryptedString: encryptedProviderKey }, providerKey] =
      await legacyKeys.makeOrgKey<ProviderKey>(userId);
    const organizationKey = await firstValueFrom(organizationKey$);
    const { encryptedString: encryptedOrganizationKey } = await encrypt.wrapSymmetricKey(
      organizationKey,
      providerKey,
    );

    if (!encryptedProviderKey || !encryptedOrganizationKey) return fail();

    try {
      const providerId = await organizationBillingApi.setupBusinessUnit(organizationId, {
        userId,
        token,
        providerKey: encryptedProviderKey,
        organizationKey: encryptedOrganizationKey,
      });
      await sync.fullSync(true);
      billingNotifications.showSuccess(t("providerSetup"));
      return navigate(`/providers/${providerId}`);
    } catch (error) {
      billingNotifications.handleError(error);
      return false;
    }
  };

  const { loading, authed, email } = useProviderAcceptFlow({
    requiredParameters: ["organizationId", "email", "token"],
    failedMessage: "emergencyInviteAcceptFailed",
    failedShortMessage: "emergencyInviteAcceptFailedShort",
    authedHandler: process,
    unauthedHandler: async () => {},
  });

  if (loading) return <ProviderAcceptLoading />;
  if (authed) return null;

  return (
    <div className="tw-flex tw-flex-row tw-justify-center tw-mt-12">
      <div className="tw-w-[400px] tw-mt-5">
        <h2 className="tw-flex tw-justify-center tw-mb-4">{t("setupProvider")}</h2>
        <Card>
          <p>{t("setupProviderLoginDesc")}</p>
          <hr />
          <Button
            type="button"
            block
            buttonType="primary"
            onClick={(): void => void navigate("/login", { queryParams: { email } })}
          >
            {t("logIn")}
          </Button>
        </Card>
      </div>
    </div>
  );
}
