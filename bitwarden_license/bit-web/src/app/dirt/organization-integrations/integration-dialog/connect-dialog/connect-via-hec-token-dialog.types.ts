import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";

import { IntegrationDialogResultStatusType } from "../integration-dialog-result-status";

export type ConnectViaHecTokenDialogParams = {
  settings: Integration;
};

export interface ConnectViaHecTokenDialogResult {
  integrationSettings: Integration;
  url: string;
  token: string;
  service: string;
  success: IntegrationDialogResultStatusType | null;
}
