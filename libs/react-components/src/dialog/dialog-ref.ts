import { ComponentType } from "react";
import { Observable, Subject } from "rxjs";

export type DialogCloseRef = { closed: boolean };

export type DialogContentComponent = ComponentType;

export type DialogConfig<D = unknown, R = unknown> = {
  data?: D;
  disableClose?: boolean;
  ariaModal?: boolean;
  height?: string;
  width?: string;
  /** Keep the dialog centered on narrow viewports instead of using the responsive bottom sheet. */
  centerPosition?: boolean;
  restoreFocus?: boolean | HTMLElement;
  closeOnNavigation?: boolean;
  closePredicate?: (result?: R) => Promise<boolean>;
};

/** Framework-neutral counterpart of the Angular CL's DialogRef. */
export class DialogRef<R = unknown, D = unknown> {
  readonly closed: Observable<R | undefined>;
  readonly componentInstance: null = null;
  disableClose: boolean;
  closePredicate?: (result?: R) => Promise<boolean>;

  private readonly closedSubject = new Subject<R | undefined>();
  private closedAlready = false;

  constructor(
    readonly component: DialogContentComponent,
    readonly data: D | undefined,
    readonly isDrawer: boolean,
    readonly closeOnNavigation: boolean,
    readonly ariaModal: boolean,
    readonly width: string | undefined,
    readonly height: string | undefined,
    readonly centerPosition: boolean,
    readonly restoreFocus: boolean | HTMLElement,
    disableClose: boolean,
    closePredicate: ((result?: R) => Promise<boolean>) | undefined,
    private readonly onClose: (ref: DialogRef<R, D>) => void,
    private readonly isTop: (ref: DialogRef<R, D>) => boolean,
    private readonly onStack?: <SR, SD>(
      component: DialogContentComponent,
      config?: Omit<DialogConfig<SD, SR>, "closeOnNavigation">,
    ) => DialogRef<SR, SD>,
  ) {
    this.disableClose = disableClose;
    this.closePredicate = closePredicate;
    this.closed = this.closedSubject.asObservable();
  }

  async close(result?: R): Promise<DialogCloseRef> {
    if (this.closedAlready || !this.isTop(this)) {
      return { closed: false };
    }
    if (this.closePredicate) {
      const predicate = this.closePredicate;
      if (this.isDrawer) {
        this.closePredicate = undefined;
      }
      try {
        if (!(await predicate(result))) {
          if (this.isDrawer) {
            this.closePredicate = predicate;
          }
          return { closed: false };
        }
      } catch (error) {
        // Angular logs predicate failures and proceeds with the close.
        void error;
      }
    }
    this.finishClose(result);
    return { closed: true };
  }

  /** Updates whether escape, backdrop and the header close button may dismiss this dialog. */
  setDisableClose(value: boolean): void {
    this.disableClose = value;
  }

  /** Drawer-only: push a new entry above this one. */
  stack<SR = unknown, SD = unknown>(
    component: DialogContentComponent,
    config?: Omit<DialogConfig<SD, SR>, "closeOnNavigation">,
  ): DialogRef<SR, SD> {
    if (!this.isDrawer || !this.isTop(this) || !this.onStack) {
      throw new Error("DialogRef.stack() can only be called on the top drawer.");
    }
    return this.onStack(component, config);
  }

  /** Lock/logout teardown bypasses disableClose and closePredicate. */
  forceClose(result?: R): void {
    if (!this.closedAlready) {
      this.finishClose(result);
    }
  }

  private finishClose(result?: R): void {
    this.closedAlready = true;
    this.closedSubject.next(result);
    this.closedSubject.complete();
    this.onClose(this);
  }
}
