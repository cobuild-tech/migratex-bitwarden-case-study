import { ComponentType, createElement, useEffect, useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { firstValueFrom, map, Observable, of } from "rxjs";

import { useObservable } from "@bitwarden/react-core";

import { FocusTrap } from "../a11y/focus-trap";
import { overlayContainer } from "../overlay/overlay";
import { DialogScope } from "./dialog-context";
import { DialogConfig, DialogContentComponent, DialogRef } from "./dialog-ref";
import { ConfigurableSimpleDialog, SimpleDialogOptions } from "./simple-dialog";

export abstract class DialogService {
  abstract open<R = unknown, D = unknown>(
    component: DialogContentComponent,
    config?: DialogConfig<D, R>,
  ): DialogRef<R, D>;
  abstract openDrawer<R = unknown, D = unknown>(
    component: DialogContentComponent,
    config?: DialogConfig<D, R>,
  ): Promise<DialogRef<R, D> | undefined>;
  abstract openSimpleDialog(options: SimpleDialogOptions): Promise<boolean>;
  abstract openSimpleDialogRef(
    options: SimpleDialogOptions,
  ): DialogRef<boolean, SimpleDialogOptions>;
  abstract closeAll(): void;
}

export type DialogEntryState = {
  ref: DialogRef<unknown, unknown>;
  restoreFocus: HTMLElement | null;
  restoreTimer?: ReturnType<typeof setTimeout>;
};

/** Dialog manager used once React owns the shell; its snapshot is rendered by DialogHost. */
export class ReactDialogService extends DialogService {
  private entries: DialogEntryState[] = [];
  private readonly listeners = new Set<() => void>();
  private navigationPath?: string;
  private layoutHostCount = 0;

  open<R = unknown, D = unknown>(
    component: DialogContentComponent,
    config: DialogConfig<D, R> = {},
  ): DialogRef<R, D> {
    return this.createRef(component, config, false);
  }

  async openDrawer<R = unknown, D = unknown>(
    component: DialogContentComponent,
    config: DialogConfig<D, R> = {},
  ): Promise<DialogRef<R, D> | undefined> {
    if (!(await this.closeDrawers())) {
      return undefined;
    }
    return this.createRef(component, config, true);
  }

  openSimpleDialog(options: SimpleDialogOptions): Promise<boolean> {
    return firstValueFrom(this.openSimpleDialogRef(options).closed.pipe(map(Boolean)));
  }

  openSimpleDialogRef(options: SimpleDialogOptions): DialogRef<boolean, SimpleDialogOptions> {
    return this.open(ConfigurableSimpleDialog, {
      data: options,
      disableClose: options.disableClose,
      centerPosition: true,
    });
  }

  closeAll(): void {
    [...this.entries].reverse().forEach(({ ref }) => ref.forceClose());
  }

  /** React-router adapters call this on navigation; query-only changes do not close drawers. */
  handleNavigation(url: string): void {
    const path = url.split("?")[0];
    const changed = this.navigationPath !== undefined && path !== this.navigationPath;
    this.navigationPath = path;
    if (changed) {
      const rootDrawer = this.entries.find(({ ref }) => ref.isDrawer)?.ref;
      if (rootDrawer?.closeOnNavigation) {
        this.entries
          .filter(({ ref }) => ref.isDrawer)
          .reverse()
          .forEach(({ ref }) => ref.forceClose());
      }
    }
  }

  async closeDrawers(): Promise<boolean> {
    let top = this.topDrawer();
    while (top) {
      if (top.disableClose || !(await top.close()).closed) {
        return false;
      }
      top = this.topDrawer();
    }
    return true;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.entries;

  attachLayoutHost = () => {
    this.layoutHostCount += 1;
    this.emit();
    return () => {
      this.layoutHostCount = Math.max(0, this.layoutHostCount - 1);
      this.emit();
    };
  };

  get hasLayoutHost() {
    return this.layoutHostCount > 0;
  }

  private createRef<R, D>(
    component: DialogContentComponent,
    config: DialogConfig<D, R>,
    drawer: boolean,
  ): DialogRef<R, D> {
    const ref = new DialogRef<R, D>(
      component,
      config.data,
      drawer,
      config.closeOnNavigation ?? false,
      config.ariaModal ?? true,
      config.width,
      config.height,
      config.centerPosition ?? false,
      config.restoreFocus ?? true,
      config.disableClose ?? false,
      config.closePredicate,
      (closed) => this.remove(closed),
      (candidate) =>
        !drawer ||
        [...this.entries].reverse().find(({ ref: item }) => item.isDrawer)?.ref === candidate,
      drawer
        ? (child, childConfig) =>
            this.createRef(
              child,
              { ...childConfig, closeOnNavigation: config.closeOnNavigation },
              true,
            )
        : undefined,
    );
    const active =
      config.restoreFocus === false
        ? null
        : config.restoreFocus instanceof HTMLElement
          ? config.restoreFocus
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
    const entry: DialogEntryState = {
      ref: ref as DialogRef<unknown, unknown>,
      restoreFocus: active,
    };
    if (config.restoreFocus === undefined || config.restoreFocus === true) {
      entry.restoreTimer = setTimeout(() => {
        if (!entry.restoreFocus?.isConnected && document.activeElement instanceof HTMLElement) {
          entry.restoreFocus = document.activeElement;
        }
      });
    }
    this.entries = [...this.entries, entry];
    this.emit();
    return ref;
  }

  private remove(ref: DialogRef<unknown, unknown>): void {
    const entry = this.entries.find((candidate) => candidate.ref === ref);
    this.entries = this.entries.filter((candidate) => candidate.ref !== ref);
    this.emit();
    clearTimeout(entry?.restoreTimer);
    if (entry?.restoreFocus?.isConnected) {
      setTimeout(() => entry.restoreFocus?.focus());
    }
  }

  private topDrawer(): DialogRef<unknown, unknown> | undefined {
    return [...this.entries].reverse().find(({ ref }) => ref.isDrawer)?.ref;
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}

export const defaultDialogService = new ReactDialogService();

/** Imperative entry point for code that does not render a hook. */
export function openDialog<R = unknown, D = unknown>(
  component: ComponentType,
  config?: DialogConfig<D, R>,
): DialogRef<R, D> {
  return defaultDialogService.open(component, config);
}

export function useDialogEntries(service: ReactDialogService) {
  return useSyncExternalStore(service.subscribe, service.getSnapshot);
}

export function DialogEntry({
  entry,
  service,
  contained = false,
}: {
  entry: DialogEntryState;
  service: ReactDialogService;
  contained?: boolean;
}) {
  const { ref } = entry;
  const Content = ref.component;
  const onDismiss = () => {
    if (!ref.disableClose) {
      void ref.close();
    }
  };

  useEffect(() => {
    document.body.classList.add("tw-overflow-hidden");
    return () => {
      if (service.getSnapshot().length === 0) {
        document.body.classList.remove("tw-overflow-hidden");
      }
    };
  }, [service]);

  return (
    <div
      className={
        contained
          ? "tw-size-full"
          : `tw-fixed tw-inset-0 tw-z-[1000] tw-flex tw-justify-center ${
              ref.centerPosition ? "tw-items-center" : "tw-items-end md:tw-items-center"
            }`
      }
    >
      {!contained && (
        <div
          className="tw-fixed tw-inset-0 tw-bg-bg-overlay"
          aria-hidden="true"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) onDismiss();
          }}
        />
      )}
      <div
        className={
          ref.isDrawer
            ? contained
              ? "tw-relative tw-size-full tw-flex"
              : "tw-fixed tw-inset-y-0 tw-end-0 tw-flex"
            : "tw-relative"
        }
        role="presentation"
        style={{ width: ref.width, height: ref.height }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !ref.disableClose) {
            event.stopPropagation();
            void ref.close();
          }
        }}
      >
        <FocusTrap autoCapture>
          <div className={ref.isDrawer ? "tw-h-full" : undefined}>
            <DialogScope
              dialogRef={ref}
              data={ref.data}
              isStacked={
                ref.isDrawer && service.getSnapshot().filter((item) => item.ref.isDrawer).length > 1
              }
              closeDrawerStack={() => service.closeDrawers()}
            >
              {createElement(Content)}
            </DialogScope>
          </div>
        </FocusTrap>
      </div>
    </div>
  );
}

/** Mount once near the app root. It also force-closes every dialog when the vault locks. */
export function DialogHost({
  service = defaultDialogService,
  unlocked$,
  navigationUrl$,
}: {
  service?: ReactDialogService;
  /** Shell-owned lock state. Angular-hosted dialogs use Angular DialogService's lock handling. */
  unlocked$?: Observable<boolean>;
  /** React-router adapter's current URL, used for closeOnNavigation parity. */
  navigationUrl$?: Observable<string>;
}) {
  const entries = useDialogEntries(service);
  const lockState$ = useMemo(() => unlocked$ ?? of(true), [unlocked$]);
  const unlocked = useObservable(lockState$, true);
  const navigation$ = useMemo(() => navigationUrl$ ?? of(""), [navigationUrl$]);
  const navigationUrl = useObservable(navigation$, "");

  useEffect(() => {
    if (!unlocked) service.closeAll();
  }, [service, unlocked]);
  useEffect(() => service.handleNavigation(navigationUrl), [navigationUrl, service]);

  if (!entries.length) return null;
  const topDrawer = [...entries].reverse().find((entry) => entry.ref.isDrawer);
  const visibleEntries = entries.filter(
    (entry) => !entry.ref.isDrawer || (!service.hasLayoutHost && entry === topDrawer),
  );
  return createPortal(
    <>
      {visibleEntries.map((entry) => (
        <DialogEntry key={String(entries.indexOf(entry))} entry={entry} service={service} />
      ))}
    </>,
    overlayContainer(),
  );
}
