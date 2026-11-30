import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";

import { IntegrationDialogResultStatusType } from "../integration-dialog-result-status";

export type HecConnectDialogParams = {
  settings: Integration;
};

export interface HecConnectDialogResult {
  integrationSettings: Integration;
  url: string;
  bearerToken: string;
  index: string;
  service: string;
  success: IntegrationDialogResultStatusType | null;
}
