import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";

export const SendItemDialogResult = Object.freeze({
  Created: "created",
  Updated: "updated",
  Deleted: "deleted",
} as const);

export type SendItemDialogResult = {
  result: (typeof SendItemDialogResult)[keyof typeof SendItemDialogResult];
  send?: SendView;
};
