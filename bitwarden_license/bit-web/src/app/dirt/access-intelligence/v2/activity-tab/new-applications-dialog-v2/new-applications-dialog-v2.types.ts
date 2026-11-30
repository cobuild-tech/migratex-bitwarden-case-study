import { ApplicationHealthView } from "@bitwarden/bit-common/dirt/access-intelligence/models";
import { OrganizationId } from "@bitwarden/common/types/guid";

export interface NewApplicationsDialogV2Data {
  newApplications: ApplicationHealthView[];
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
