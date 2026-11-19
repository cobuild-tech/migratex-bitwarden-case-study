import { Button, Card } from "@bitwarden/react-components";
import { RouteParams, useI18n, useNavigate } from "@bitwarden/react-core";

import { ProviderAcceptLoading, useProviderAcceptFlow } from "../provider-accept-flow.react";

/** `providers/setup-provider`: provider owner invite dispatcher. */
export function SetupProviderPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { loading, authed, email } = useProviderAcceptFlow({
    requiredParameters: ["providerId", "email", "token"],
    failedShortMessage: "inviteAcceptFailedShort",
    failedMessage: "inviteAcceptFailed",
    authedHandler: (query: RouteParams) =>
      navigate("/providers/setup", { queryParams: { ...query } }).then(() => {}),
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
