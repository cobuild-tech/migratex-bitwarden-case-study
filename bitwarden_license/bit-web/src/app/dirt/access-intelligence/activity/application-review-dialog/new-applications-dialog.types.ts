import { ApplicationHealthReportDetail } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { OrganizationId } from "@bitwarden/common/types/guid";

export interface NewApplicationsDialogData {
  newApplications: ApplicationHealthReportDetail[];
  organizationId: OrganizationId;
  hasExistingCriticalApplications: boolean;
}

export const DialogView = Object.freeze({
  SelectApplications: "select",
  AssignTasks: "assign",
} as const);
export type DialogView = (typeof DialogView)[keyof typeof DialogView];

export const NewApplicationsDialogResultType = Object.freeze({
  Close: "close",
  Complete: "complete",
} as const);
export type NewApplicationsDialogResultType =
  (typeof NewApplicationsDialogResultType)[keyof typeof NewApplicationsDialogResultType];
