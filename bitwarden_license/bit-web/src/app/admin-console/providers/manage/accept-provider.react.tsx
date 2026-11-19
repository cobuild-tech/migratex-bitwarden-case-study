import { useState } from "react";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderUserAcceptRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-user-accept.request";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Button, Typography } from "@bitwarden/react-components";
import { RouteParams, useI18n, useNavigate, useService } from "@bitwarden/react-core";

import {
  ProviderAcceptLoading,
  ProviderRouterButton,
  useProviderAcceptFlow,
} from "../provider-accept-flow.react";

type ProviderInvite = {
  name: string;
  providerUserId: string;
  token: string;
};

/** `providers/accept-provider`: accepts or dispatches an MSP provider invite. */
export function AcceptProviderPage() {
  const api = useService(ApiService);
  const platform = useService(PlatformUtilsService);
  const navigate = useNavigate();
  const { t } = useI18n();
  const [invite, setInvite] = useState<ProviderInvite>({
    name: "",
    providerUserId: "",
    token: "",
  });

  const { loading, authed, email } = useProviderAcceptFlow({
    requiredParameters: ["providerId", "providerUserId", "token"],
    failedShortMessage: "inviteAcceptFailedShort",
    failedMessage: "providerInviteAcceptFailed",
    authedHandler: async (query: RouteParams) => {
      await api.postProviderUserAccept(
        query.providerId,
        query.providerUserId,
        new ProviderUserAcceptRequest({ token: query.token }),
      );
      platform.showToast("success", t("inviteAccepted"), t("providerInviteAcceptedDesc"), {
        timeout: 10000,
      });
      void navigate("/vault");
    },
    unauthedHandler: async (query: RouteParams) => {
      setInvite({
        name: query.providerName ?? "",
        providerUserId: query.providerUserId,
        token: query.token,
      });
    },
  });

  if (loading) return <ProviderAcceptLoading className="tw-mt-5" />;
  if (authed) return null;

  return (
    <div>
      <Typography as="p" variant="body1" className="tw-text-center">
        {invite.name} <span className="tw-font-medium">{email}</span>
      </Typography>
      <Typography as="p" variant="body1">
        {t("joinProviderDesc")}
      </Typography>
      <hr />
      <div className="tw-flex tw-gap-2">
        <ProviderRouterButton to="/login" queryParams={{ email }} buttonType="primary" block>
          {t("logIn")}
        </ProviderRouterButton>
        <Button
          type="button"
          buttonType="primary"
          block
          onClick={(): void =>
            void navigate("/finish-signup", {
              queryParams: {
                email,
                providerUserId: invite.providerUserId,
                providerInviteToken: invite.token,
              },
            })
          }
        >
          {t("createAccount")}
        </Button>
      </div>
    </div>
  );
}
