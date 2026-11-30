import { IntegrationType } from "@bitwarden/common/enums";

/** Route `data` consumed by {@link SmIntegrationsTabComponent} to render a single tab. */
export type SmIntegrationsTabData = {
  integrationType: IntegrationType;
  descriptionKey: string;
  tooltipKey: string;
  ariaKey: string;
};
