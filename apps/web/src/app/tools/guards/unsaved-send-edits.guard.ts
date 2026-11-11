import { inject } from "@angular/core";
import { CanDeactivateFn } from "@angular/router";

import { SendFormService } from "@bitwarden/send-ui";

import { SendComponent } from "../send/send.component";

import { unsavedSendEditsHandler } from "./unsaved-send-edits-handler";

export const unsavedSendEditsGuard: CanDeactivateFn<SendComponent> = async (component) => {
  // Angular passes null when the component has already been destroyed mid-navigation
  // (e.g. during logout teardown). No edits to save in that case — allow the navigation.
  if (component == null) {
    return true;
  }
  if ("saveUnsavedSendEdits" in component) {
    return component.saveUnsavedSendEdits();
  }

  // React routes are mounted by ReactRouteHostComponent, so the routed Angular component no
  // longer owns the method above; the React Sends page registers the same behavior instead.
  const reactHandler = unsavedSendEditsHandler();
  if (reactHandler) {
    return reactHandler();
  }
  return inject(SendFormService).promptForUnsavedEdits();
};
