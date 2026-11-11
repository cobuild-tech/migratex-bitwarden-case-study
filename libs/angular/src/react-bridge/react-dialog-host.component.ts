import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  NgZone,
  OnDestroy,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { ComponentType, createElement, StrictMode } from "react";
import { createRoot, Root } from "react-dom/client";

import { DIALOG_DATA, DialogRef as AngularDialogRef, DrawerService } from "@bitwarden/components";
import { DialogScope } from "@bitwarden/react-components";
import { ReactAppProviders } from "@bitwarden/react-core";

import { AngularInjectorLocator } from "./angular-injector-locator";
import { AngularNavigation } from "./angular-navigation";

export type ReactDialogHostData = { component: ComponentType; data: unknown };

/** Angular CDK host for React dialog content during coexistence. */
@Component({
  selector: "bit-react-dialog-host",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReactDialogHostComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly zone = inject(NgZone);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly dialogRef = inject(AngularDialogRef);
  private readonly drawerService = inject(DrawerService);
  private readonly data = inject<ReactDialogHostData>(DIALOG_DATA);
  private readonly root: Root = createRoot(this.host.nativeElement, {
    onUncaughtError: (error) => this.errorHandler.handleError(error),
  });
  private readonly accessibilityFrame: { value?: number } = {};
  // Kept stable across re-renders so provider consumers don't resubscribe.
  private readonly locator = new AngularInjectorLocator(this.injector);
  private readonly navigation = new AngularNavigation(this.router, this.route, this.zone);
  private readonly view = { ready: false };

  constructor() {
    // Re-render when the layout switches between push and overlay; `bit-dialog` re-reads it too.
    effect(() => {
      const pushMode = this.drawerService.isPushMode();
      if (this.view.ready) {
        this.render(pushMode);
      }
    });
  }

  ngAfterViewInit(): void {
    this.view.ready = true;
    this.render(this.drawerService.isPushMode());
    // React's Dialog owns the labelled dialog role. Keep CDK as the overlay/focus container only.
    this.accessibilityFrame.value = requestAnimationFrame(() => {
      const container = this.host.nativeElement.closest<HTMLElement>(".cdk-dialog-container");
      container?.setAttribute("role", "presentation");
      container?.removeAttribute("aria-modal");
      container?.removeAttribute("aria-labelledby");
    });
  }

  private render(pushMode: boolean): void {
    this.root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          ReactAppProviders,
          {
            locator: this.locator,
            navigation: this.navigation,
          },
          createElement(
            DialogScope,
            {
              dialogRef: this.dialogRef as never,
              data: this.data.data,
              isStacked: this.dialogRef.isDrawer === true && this.drawerService.stackDepth() > 1,
              closeDrawerStack: () => this.drawerService.closeAll(),
              drawerPushMode: pushMode,
              declarePushWidth: (widthRem: number) =>
                this.zone.run(() =>
                  this.drawerService.declarePushWidth(
                    widthRem * parseFloat(getComputedStyle(document.documentElement).fontSize),
                  ),
                ),
            },
            createElement(this.data.component),
          ),
        ),
      ),
    );
  }

  ngOnDestroy(): void {
    if (this.accessibilityFrame.value !== undefined) {
      cancelAnimationFrame(this.accessibilityFrame.value);
    }
    this.root.unmount();
  }
}
