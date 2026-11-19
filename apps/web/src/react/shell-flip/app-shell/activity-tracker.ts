import { firstValueFrom, map } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";

export const IDLE_TIMEOUT_MS = 60_000 * 10;
const ACTIVITY_THROTTLE_MS = 250;

/** The events `AppComponent` listened to on `window`. */
export const ACTIVITY_EVENTS = [
  "mousemove",
  "mousedown",
  "touchstart",
  "click",
  "scroll",
  "keypress",
] as const;

/**
 * `AppComponent.recordActivity`: stamps the active account's last activity (throttled to once per
 * 250 ms) and disconnects server notifications after ten idle minutes, reconnecting on the next
 * activity.
 */
export class ActivityTracker {
  private lastActivity: Date | null = null;
  private idleTimer: number | null = null;
  private isIdle = false;

  constructor(
    private readonly accountService: AccountService,
    private readonly serverNotificationsService: ServerNotificationsService,
  ) {}

  /** Listens on `target`; the returned function removes the listeners and the idle timer. */
  start(target: Window = window): () => void {
    const listener = (): void => {
      void this.recordActivity();
    };
    for (const event of ACTIVITY_EVENTS) {
      target.addEventListener(event, listener, { passive: true });
    }
    return () => {
      for (const event of ACTIVITY_EVENTS) {
        target.removeEventListener(event, listener);
      }
      this.clearIdleTimer();
    };
  }

  async recordActivity(): Promise<void> {
    const activeUserId = await firstValueFrom(
      this.accountService.activeAccount$.pipe(map((a) => a?.id)),
    );
    const now = new Date();
    if (
      this.lastActivity != null &&
      now.getTime() - this.lastActivity.getTime() < ACTIVITY_THROTTLE_MS
    ) {
      return;
    }

    this.lastActivity = now;
    await this.accountService.setAccountActivity(activeUserId!, now);
    if (this.isIdle) {
      this.isIdle = false;
      this.idleStateChanged();
    }
    this.clearIdleTimer();
    this.idleTimer = window.setTimeout(() => {
      if (!this.isIdle) {
        this.isIdle = true;
        this.idleStateChanged();
      }
    }, IDLE_TIMEOUT_MS);
  }

  private clearIdleTimer() {
    if (this.idleTimer != null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private idleStateChanged() {
    if (this.isIdle) {
      this.serverNotificationsService.disconnectFromInactivity();
    } else {
      this.serverNotificationsService.reconnectFromActivity();
    }
  }
}
