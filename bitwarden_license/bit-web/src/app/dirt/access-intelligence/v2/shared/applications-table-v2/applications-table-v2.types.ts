import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

/** Row data for a single application entry in the applications table. */
export type ApplicationTableRowV2 = {
  applicationName: string;
  atRiskPasswordCount: number;
  passwordCount: number;
  atRiskMemberCount: number;
  memberCount: number;
  isMarkedAsCritical: boolean;
  iconCipher?: CipherView;
};
