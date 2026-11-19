import { IntegrationType } from "@bitwarden/common/enums";
import { Typography } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  IntegrationGrid,
  useIntegrationState,
} from "../../../dirt/organization-integrations/integrations.react";

import type { SmIntegrationsTabData } from "./sm-integrations-tab.component";

/** React counterpart of the route-data-driven `SmIntegrationsTabComponent`. */
export function SmIntegrationsTabPage({
  integrationType,
  descriptionKey,
  tooltipKey,
  ariaKey,
}: SmIntegrationsTabData) {
  const { t } = useI18n();
  const { integrations: allIntegrations } = useIntegrationState();
  const integrations = allIntegrations.filter(
    (integration) => integration.type === integrationType,
  );

  return (
    <section className="tw-mb-9">
      <Typography as="p" variant="body1">
        {t(descriptionKey)}
      </Typography>
      <IntegrationGrid
        integrations={integrations}
        tooltipI18nKey={tooltipKey}
        ariaI18nKey={ariaKey}
      />
    </section>
  );
}

export function SmIntegrationsPage() {
  return (
    <SmIntegrationsTabPage
      integrationType={IntegrationType.Integration}
      descriptionKey="integrationsDesc"
      tooltipKey="smIntegrationTooltip"
      ariaKey="smIntegrationCardAriaLabel"
    />
  );
}

export function SmSdksPage() {
  return (
    <SmIntegrationsTabPage
      integrationType={IntegrationType.SDK}
      descriptionKey="sdksDesc"
      tooltipKey="smSdkTooltip"
      ariaKey="smSdkAriaLabel"
    />
  );
}
