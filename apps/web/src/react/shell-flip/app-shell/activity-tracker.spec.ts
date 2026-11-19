import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { UserId } from "@bitwarden/common/types/guid";

import { ActivityTracker, IDLE_TIMEOUT_MS } from "./activity-tracker";

const userId = "user-1" as UserId;

describe("ActivityTracker", () => {
  let accountService: ReturnType<typeof mock<AccountService>>;
  let serverNotifications: ReturnType<typeof mock<ServerNotificationsService>>;
  let tracker: ActivityTracker;

  beforeEach(() => {
    jest.useFakeTimers();
    accountService = mock<AccountService>();
    (accountService as any).activeAccount$ = of({ id: userId });
    serverNotifications = mock<ServerNotificationsService>();
    tracker = new ActivityTracker(accountService, serverNotifications);
  });

  afterEach(() => jest.useRealTimers());

  it("stamps the active account's activity", async () => {
    await tracker.recordActivity();
    expect(accountService.setAccountActivity).toHaveBeenCalledWith(userId, expect.any(Date));
  });

  it("throttles stamps closer than 250 ms", async () => {
    await tracker.recordActivity();
    jest.advanceTimersByTime(100);
    await tracker.recordActivity();
    expect(accountService.setAccountActivity).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(200);
    await tracker.recordActivity();
    expect(accountService.setAccountActivity).toHaveBeenCalledTimes(2);
  });

  it("disconnects after ten idle minutes and reconnects on the next activity", async () => {
    await tracker.recordActivity();
    jest.advanceTimersByTime(IDLE_TIMEOUT_MS - 1);
    expect(serverNotifications.disconnectFromInactivity).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(serverNotifications.disconnectFromInactivity).toHaveBeenCalledTimes(1);

    await tracker.recordActivity();
    expect(serverNotifications.reconnectFromActivity).toHaveBeenCalledTimes(1);
  });

  it("listens for the same window events and removes them on cleanup", async () => {
    const stop = tracker.start(window);
    window.dispatchEvent(new Event("mousemove"));
    await Promise.resolve();
    await Promise.resolve();
    expect(accountService.setAccountActivity).toHaveBeenCalledTimes(1);

    stop();
    jest.advanceTimersByTime(IDLE_TIMEOUT_MS);
    expect(serverNotifications.disconnectFromInactivity).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    window.dispatchEvent(new Event("click"));
    await Promise.resolve();
    expect(accountService.setAccountActivity).toHaveBeenCalledTimes(1);
  });
});
