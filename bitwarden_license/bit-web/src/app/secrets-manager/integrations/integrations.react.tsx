import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { TabNavBar } from "@bitwarden/react-components";
import { useI18n, useIsActive, useParams, useService } from "@bitwarden/react-core";
import { AngularRouterOutlet } from "@bitwarden/web-vault/react/angular-router-outlet";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { NewMenu } from "../shared/new-menu.react";
import { secretsManagerIntegrations } from "./integrations-data";

/** React route shell for `#/sm/:organizationId/integrations`. */
export function SecretsManagerIntegrationsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const state = useService(IntegrationStateService);
  const base = `/sm/${organizationId ?? ""}/integrations`;
  const integrationsActive = useIsActive([base, "integrations"]);
  const sdksActive = useIsActive([base, "sdks"]);

  // Match the Angular constructor: populate shared state before the routed tab renders.
  state.setIntegrations(secretsManagerIntegrations);

  const tabs = [
    {
      label: t("integrations"),
      href: `#${base}/integrations`,
      active: integrationsActive,
    },
    {
      label: t("sdks"),
      href: `#${base}/sdks`,
      active: sdksActive,
    },
  ];

  return (
    <>
      <WebHeader title={t("integrations")} tabs={<TabNavBar links={tabs} />}>
        <NewMenu />
      </WebHeader>
      <AngularRouterOutlet />
    </>
  );
}
