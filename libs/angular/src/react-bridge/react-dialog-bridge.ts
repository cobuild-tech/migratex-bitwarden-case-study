import { Injectable, Injector } from "@angular/core";
import { ComponentType } from "react";
import { firstValueFrom, map } from "rxjs";

import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  ConfigurableSimpleDialog,
  DialogConfig,
  DialogRef,
  SimpleDialogOptions,
} from "@bitwarden/react-components";

import { ReactDialogHostComponent, ReactDialogHostData } from "./react-dialog-host.component";

/** Lets either framework open React dialog content while Angular still owns overlays/drawers. */
@Injectable({ providedIn: "root" })
export class ReactDialogBridge {
  private readonly dialogs: AngularDialogService;

  constructor(injector: Injector) {
    this.dialogs = injector.get(AngularDialogService);
  }

  open<R = unknown, D = unknown>(component: ComponentType, config: DialogConfig<D, R> = {}) {
    const { data, ...dialogConfig } = config;
    return this.dialogs.open<R, ReactDialogHostData>(ReactDialogHostComponent, {
      ...dialogConfig,
      data: { component, data },
    }) as unknown as DialogRef<R, D>;
  }

  async openDrawer<R = unknown, D = unknown>(
    component: ComponentType,
    config: DialogConfig<D, R> = {},
  ) {
    const { data, ...dialogConfig } = config;
    return (await this.dialogs.openDrawer<R, ReactDialogHostData>(ReactDialogHostComponent, {
      ...dialogConfig,
      data: { component, data },
    })) as unknown as DialogRef<R, D> | undefined;
  }

  openSimpleDialog(options: SimpleDialogOptions): Promise<boolean> {
    return firstValueFrom(this.openSimpleDialogRef(options).closed.pipe(map(Boolean)));
  }

  openSimpleDialogRef(options: SimpleDialogOptions): DialogRef<boolean, SimpleDialogOptions> {
    return this.open(ConfigurableSimpleDialog, {
      data: options,
      disableClose: options.disableClose,
    });
  }

  closeAll(): void {
    this.dialogs.closeAll();
  }
}
