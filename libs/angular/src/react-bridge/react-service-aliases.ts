import { ProviderToken } from "@angular/core";

import { COPY_CLICK_LISTENER, ToastService } from "@bitwarden/components";
import {
  CopyClickListener as ReactCopyClickListener,
  ToastService as ReactToastService,
} from "@bitwarden/react-components";

/**
 * React tokens for services that live in the Angular CL. React can't import the Angular classes as
 * tokens (that would pull the Angular CL into the React libraries), so it declares its own
 * abstract tokens and the bridge resolves them to the Angular providers: one toast container and
 * one copy listener for both frameworks.
 */
export const REACT_SERVICE_ALIASES = new Map<unknown, ProviderToken<unknown>>([
  [ReactToastService, ToastService],
  [ReactCopyClickListener, COPY_CLICK_LISTENER],
]);
