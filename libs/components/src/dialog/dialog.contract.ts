// Angular-free dialog contract. Only `import type` from Angular/CDK so React builds can import the
// tokens without pulling in the CDK implementation (`CdkDialogService` in dialog.service.ts).
import type {
  DialogConfig as CdkDialogConfig,
  DialogRef as CdkDialogRefBase,
  DialogCloseOptions,
} from "@angular/cdk/dialog";
import type { ComponentType } from "@angular/cdk/overlay";
import type { TemplateRef } from "@angular/core";
import type { Observable } from "rxjs";

import type { DrawerRef } from "./dialog-ref";
import type { SimpleDialogOptions } from "./simple-dialog/types";

export type DialogCloseRef = {
  /** A boolean indicating whether the close succeeded */
  closed: boolean;
};

export abstract class DialogRef<R = unknown, C = unknown> implements Pick<
  CdkDialogRefBase<R, C>,
  "close" | "closed" | "disableClose" | "componentInstance"
> {
  abstract readonly isDrawer?: boolean;

  // --- From CdkDialogRefBase ---
  abstract close(result?: R, options?: DialogCloseOptions): Promise<DialogCloseRef>;
  abstract readonly closed: Observable<R | undefined>;
  abstract disableClose: boolean | undefined;
  /**
   * @deprecated
   * Does not work with drawer dialogs.
   **/
  abstract componentInstance: C | null;

  /**
   * An optional predicate called before closing. Return `true` to allow the close, `false` to
   * prevent it (e.g. to ask the user to confirm discarding unsaved changes). Settable at
   * runtime so a dialog component can gate its own close based on its own state.
   */
  closePredicate?: (result?: R) => Promise<boolean>;
}

export type DialogConfig<D = unknown, R = unknown> = Pick<
  CdkDialogConfig<D, R>,
  | "data"
  | "disableClose"
  | "ariaModal"
  | "positionStrategy"
  | "height"
  | "width"
  | "restoreFocus"
  | "closeOnNavigation"
> & {
  closePredicate?: (result?: R) => Promise<boolean>;
};

/**
 * Injection token and contract for opening dialogs. Angular clients get `CdkDialogService`
 * (registered by `DialogModule`); the React web container maps this token to its own service.
 */
export abstract class DialogService {
  abstract open<R = unknown, D = unknown, C = unknown>(
    componentOrTemplateRef: ComponentType<C> | TemplateRef<C>,
    config?: DialogConfig<D, R>,
  ): DialogRef<R, C>;

  /**
   * Opens a dialog in the side drawer, replacing any currently open drawer stack.
   * Returns undefined if the root drawer's closePredicate prevented it from closing.
   */
  abstract openDrawer<R = unknown, D = unknown, C = unknown>(
    component: ComponentType<C>,
    config?: DialogConfig<D, R>,
  ): Promise<DrawerRef<R, C> | undefined>;

  /** Opens a simple dialog, returns true if the user accepted the dialog. */
  abstract openSimpleDialog(simpleDialogOptions: SimpleDialogOptions): Promise<boolean>;

  /** Opens a simple dialog and returns its ref. Prefer `openSimpleDialog`. */
  abstract openSimpleDialogRef(simpleDialogOptions: SimpleDialogOptions): DialogRef<boolean>;

  /** Close all open dialogs and drawers, ignoring closePredicates. */
  abstract closeAll(): void;
}
