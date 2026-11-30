import { ApplicationHealthReportDetailEnriched } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";

export type CipherIcon = CipherViewLike | undefined;

export type ApplicationTableDataSource = ApplicationHealthReportDetailEnriched & {
  iconCipher: CipherIcon;
};
