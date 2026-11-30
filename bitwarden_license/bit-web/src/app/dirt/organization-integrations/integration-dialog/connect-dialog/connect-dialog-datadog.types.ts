import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";

import { IntegrationDialogResultStatusType } from "../integration-dialog-result-status";

export type DatadogConnectDialogParams = {
  settings: Integration;
};

export interface DatadogConnectDialogResult {
  integrationSettings: Integration;
  url: string;
  apiKey: string;
  service: string;
  success: IntegrationDialogResultStatusType | null;
}
