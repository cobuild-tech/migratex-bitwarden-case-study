import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  NgZone,
  OnDestroy,
  StaticProvider,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { ComponentType, createElement, StrictMode } from "react";
import { createRoot, Root } from "react-dom/client";

import { ReactAppProviders } from "@bitwarden/react-core";

import { AngularInjectorLocator } from "./angular-injector-locator";
import { AngularNavigation } from "./angular-navigation";

/** Route `data` key holding the React page a {@link ReactRouteHostComponent} renders. */
export const REACT_PAGE = "reactPage";

/**
 * Route `data` key holding providers the host creates in a child of its own node injector, the
 * React counterpart of a component's `providers`. Set through `reactRoute()`.
 */
export const REACT_COMPONENT_PROVIDERS = "reactComponentProviders";

/**
 * Renders a React page as an Angular route component. The page gets services from this route's
 * injector and navigation from the Angular router. Registered through `reactRoute()`.
 */
@Component({
  selector: "bit-react-route-host",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReactRouteHostComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly ngZone = inject(NgZone);
  private readonly errorHandler = inject(ErrorHandler);

  /** Created once for the host element; rendered into after the view is ready. */
  private readonly root: Root = createRoot(this.host.nativeElement, {
    onUncaughtError: (error) => this.errorHandler.handleError(error),
  });

  ngAfterViewInit(): void {
    const page = this.route.snapshot.data[REACT_PAGE] as ComponentType | undefined;
    if (page == null) {
      throw new Error(`ReactRouteHostComponent needs a React page in route data["${REACT_PAGE}"].`);
    }

    this.root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          ReactAppProviders,
          {
            locator: new AngularInjectorLocator(this.pageInjector()),
            navigation: new AngularNavigation(this.router, this.route, this.ngZone),
          },
          createElement(page),
        ),
      ),
    );
  }

  /** The host injector, or a child of it holding the route's component-level providers. */
  private pageInjector(): Injector {
    const providers = this.route.snapshot.data[REACT_COMPONENT_PROVIDERS] as
      StaticProvider[] | undefined;
    return providers?.length
      ? Injector.create({ providers, parent: this.injector })
      : this.injector;
  }

  ngOnDestroy(): void {
    this.root.unmount();
  }
}
