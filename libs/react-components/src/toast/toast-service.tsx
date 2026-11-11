import { CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useService } from "@bitwarden/react-core";

import { calculateToastTimeout, Toast, ToastVariant } from "./toast";

export type ToastOptions = {
  /** How long the toast persists, in ms. Defaults to {@link calculateToastTimeout}. */
  timeout?: number;
  message: string | string[];
  variant?: ToastVariant;
  title?: string;
};

/**
 * Shows toast notifications. The React token for the CL's `ToastService`: while Angular hosts the
 * app, the bridge resolves it to the Angular service, so React and Angular toasts share one
 * container. {@link ReactToastService} implements it once React owns the shell.
 */
export abstract class ToastService {
  abstract showToast(options: ToastOptions): void;

  /**
   * @deprecated use `showToast` instead
   *
   * Converts options object from PlatformUtilsService
   */
  _showToast(options: {
    type: "error" | "success" | "warning" | "info";
    title: string;
    text: string | string[];
    options?: { timeout?: number };
  }): void {
    this.showToast({
      message: options.text,
      variant: options.type,
      title: options.title,
      timeout: options.options?.timeout,
    });
  }
}

/** The CL's `BitwardenToastrGlobalConfig`. */
export const toastConfig = {
  timeOut: 5000,
  extendedTimeOut: 2000,
  maxOpened: 5,
  autoDismiss: true,
  newestOnTop: true,
  easeTime: 300,
};

type ToastRecord = {
  id: number;
  options: ToastOptions;
  timeOut: number;
  active: boolean;
  /** Counted against `maxOpened` (`currentlyActive`), which happens before it activates. */
  counted: boolean;
  /** Asked to close: fades out, then is removed. */
  closing: boolean;
};

/**
 * `ToastService` without Angular: ngx-toastr's queueing (at most five shown, the oldest
 * auto-dismissed, newest on top) rendered by {@link ToastContainer}.
 */
export class ReactToastService extends ToastService {
  private toasts: ToastRecord[] = [];
  private nextId = 0;
  private readonly listeners = new Set<() => void>();

  showToast(options: ToastOptions): void {
    const timeOut =
      options.timeout != null && options.timeout > 0
        ? options.timeout
        : calculateToastTimeout(options.message);
    const keepInactive = this.currentlyActive() >= toastConfig.maxOpened;
    if (keepInactive && toastConfig.autoDismiss && this.toasts.length) {
      this.close(this.toasts[0].id);
    }
    const record: ToastRecord = {
      id: ++this.nextId,
      options,
      timeOut,
      active: false,
      counted: !keepInactive,
      closing: false,
    };
    this.toasts = [...this.toasts, record];
    this.emit();
    if (!keepInactive) {
      // ngx-toastr activates on the next macrotask.
      setTimeout(() => this.update(record.id, { active: true }));
    }
  }

  /** `ToastRef.manualClose()`: fade out, then remove. */
  close(id: number): void {
    this.update(id, { closing: true });
  }

  /** `ToastrService.remove()`: drop it and activate the next waiting toast. */
  remove(id: number): void {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    const waiting = this.toasts.find((t) => !t.counted);
    if (waiting && this.currentlyActive() < toastConfig.maxOpened) {
      this.toasts = this.toasts.map((t) =>
        t === waiting ? { ...t, counted: true, active: true } : t,
      );
    }
    this.emit();
  }

  private currentlyActive() {
    return this.toasts.filter((t) => t.counted).length;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.toasts;

  private update(id: number, patch: Partial<ToastRecord>) {
    this.toasts = this.toasts.map((t) => (t.id === id ? { ...t, ...patch } : t));
    this.emit();
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }
}

/** One toast's lifecycle: ngx-toastr's `Toast` component, with `BitwardenToastrComponent`'s content. */
function ToastHost({ record, service }: { record: ToastRecord; service: ReactToastService }) {
  const [removed, setRemoved] = useState(false);
  const [width, setWidth] = useState(-1);
  const timers = useRef<{
    timeout?: ReturnType<typeof setTimeout>;
    interval?: ReturnType<typeof setInterval>;
    hideTime: number;
    timeOut: number;
  }>({ hideTime: 0, timeOut: record.timeOut });

  // `ToastRef.manualClose()` (auto-dismissal) fades the toast out like `remove()` does.
  const state = removed || record.closing ? "removed" : record.active ? "active" : "inactive";

  const clearTimers = () => {
    clearTimeout(timers.current.timeout);
    clearInterval(timers.current.interval);
  };

  /** `remove()`: fade out, then let the service drop it. */
  const remove = () => {
    clearTimeout(timers.current.timeout);
    if (!removed) {
      setRemoved(true);
      timers.current.timeout = setTimeout(() => service.remove(record.id), toastConfig.easeTime);
    }
  };

  const startTimer = (ms: number) => {
    clearTimers();
    const t = timers.current;
    t.timeOut = ms;
    t.hideTime = Date.now() + ms;
    t.timeout = setTimeout(remove, ms);
    // progressBar: true, decreasing
    t.interval = setInterval(() => {
      setWidth((w) => {
        if (w === 0 || w === 100 || !t.timeOut) {
          return w;
        }
        return Math.min(100, Math.max(0, ((t.hideTime - Date.now()) / t.timeOut) * 100));
      });
    }, 10);
  };

  // `activateToast()`
  useEffect(() => {
    if (record.active) {
      startTimer(record.timeOut);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.active]);

  useEffect(() => {
    if (record.closing) {
      clearTimers();
      const timeout = setTimeout(() => service.remove(record.id), toastConfig.easeTime);
      return () => clearTimeout(timeout);
    }
  }, [record.closing, record.id, service]);

  useEffect(() => clearTimers, []);

  /** `stickAround()`: hovering stops the countdown and empties the progress bar. */
  const onMouseEnter = () => {
    if (state === "removed") {
      return;
    }
    clearTimers();
    timers.current.timeOut = 0;
    timers.current.hideTime = 0;
    setWidth(0);
  };

  /** `delayedHideToast()`: leaving restarts it with the extended timeout. */
  const onMouseLeave = () => {
    if (state === "removed") {
      return;
    }
    setWidth(-1);
    startTimer(toastConfig.extendedTimeOut);
  };

  const style: CSSProperties = {
    display: state === "inactive" ? "none" : undefined,
    opacity: state === "active" ? 1 : 0,
    transition: `opacity ${toastConfig.easeTime}ms ease-in`,
  };

  return (
    <div
      {...{ "toast-component": "" }}
      className=" ngx-toastr"
      style={style}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <Toast
        title={record.options.title}
        variant={record.options.variant}
        message={record.options.message}
        progressWidth={width}
        onClose={remove}
      />
    </div>
  );
}

/**
 * `<bit-toast-container>` for {@link ReactToastService}: where toasts render. Place it once, as the
 * web app does at the end of its root template.
 */
export function ToastContainer() {
  const service = useService(ToastService);
  if (!(service instanceof ReactToastService)) {
    // While Angular hosts the app, its own `<bit-toast-container>` shows toasts.
    return <bit-toast-container />;
  }
  return <ReactToastContainer service={service} />;
}

function ReactToastContainer({ service }: { service: ReactToastService }) {
  const toasts = useSyncExternalStore(service.subscribe, service.getSnapshot);
  // ngx-toastr creates the `#toast-container` pane with the first toast and keeps it.
  const [created, setCreated] = useState(false);
  if (!created && toasts.length > 0) {
    setCreated(true);
  }
  const ordered = toastConfig.newestOnTop ? [...toasts].reverse() : toasts;
  return (
    <bit-toast-container>
      <div role="status" aria-live="polite" aria-atomic="true">
        {created && (
          <div id="toast-container" className="toast-top-right toast-container">
            {ordered.map((record) => (
              <ToastHost key={record.id} record={record} service={service} />
            ))}
          </div>
        )}
      </div>
    </bit-toast-container>
  );
}
