import { fireEvent, screen, waitFor } from "@testing-library/react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/components";
import { EventService } from "@bitwarden/web-vault/app/dirt/event-logs";
import { EventExportService } from "@bitwarden/web-vault/app/tools/event-export";
import { renderReport } from "@bitwarden/web-vault/react/reports/report-test-utils";

import { ProviderEventsPage } from "./events.react";

jest.mock("@bitwarden/web-vault/react/angular-component-host", () => ({
  AngularComponentHost: () => null,
}));

function setup({
  useEvents = true,
  vfo1 = false,
  pages = [[{ type: EventType.User_LoggedIn, actingUserId: "u1", providerOrganizationId: "po1" }]],
  formatThrows = false,
}: {
  useEvents?: boolean;
  vfo1?: boolean;
  pages?: Record<string, unknown>[][];
  formatThrows?: boolean;
} = {}) {
  const getEventsProvider = jest.fn(async (_p, _s, _e, token: string | null) => {
    const index = token == null ? 0 : Number(token);
    const data = pages[index].map((r) => ({
      date: "2024-01-01T00:00:00Z",
      ipAddress: "1.1.1.1",
      ...r,
    }));
    return { data, continuationToken: index + 1 < pages.length ? String(index + 1) : null };
  });
  const getProviderOrganizations = jest.fn(async () => ({
    data: [{ id: "po1", organizationName: "Client Co" }],
  }));
  const getEventInfo = jest.fn(async (_r, options) => ({
    message: `Event for ${options.getOrganizationName(_r) ?? "none"}`,
    humanReadableMessage: "",
    appIcon: "bwi-globe",
    appName: "Web",
  }));
  const download = jest.fn();
  const showToast = jest.fn();
  const services = new Map<unknown, unknown>([
    [AccountService, { activeAccount$: of({ id: "user" }) }],
    [ProviderService, { get$: jest.fn(() => of({ id: "p1", useEvents })) }],
    [
      ApiService,
      {
        getEventsProvider,
        getProviderUsers: jest.fn(async () => ({
          data: [{ id: "pu1", userId: "u1", name: "Pat Admin", email: "pat@msp.com" }],
        })),
      },
    ],
    [ProviderApiServiceAbstraction, { getProviderOrganizations }],
    [
      ConfigService,
      { getFeatureFlag: jest.fn(async () => vfo1), getFeatureFlag$: jest.fn(() => of(false)) },
    ],
    [
      EventService,
      {
        getDefaultDateFilters: () => ["2024-01-01T00:00", "2024-01-02T00:00"],
        formatDateFilters: () => {
          if (formatThrows) throw new Error("bad");
          return ["start", "end"];
        },
        getEventInfo,
      },
    ],
    [
      EventExportService,
      { getEventExport: jest.fn(async () => "csv"), getFileName: (p: string) => `${p}.csv` },
    ],
    [FileDownloadService, { download }],
    [ToastService, { showToast }],
    [LogService, { error: jest.fn(), warning: jest.fn() }],
  ]);
  const view = renderReport(<ProviderEventsPage />, services, { params: { providerId: "p1" } });
  return {
    ...view,
    getEventsProvider,
    getProviderOrganizations,
    getEventInfo,
    download,
    showToast,
  };
}

describe("ProviderEventsPage", () => {
  it("resolves provider user names and skips the client-org lookup when VFO1 is off", async () => {
    const { getProviderOrganizations, getEventInfo } = setup();
    expect((await screen.findByText("Pat Admin")).getAttribute("title")).toBe("pat@msp.com");
    expect(screen.getByText("Event for none")).toBeTruthy();
    expect(getProviderOrganizations).not.toHaveBeenCalled();
    expect(getEventInfo.mock.calls[0][1].disableLink).toBe(true);
  });

  it("names the client organization in event copy when VFO1 is on", async () => {
    setup({ vfo1: true });
    expect(await screen.findByText("Event for Client Co")).toBeTruthy();
  });

  it("shows unknown and installation users like Angular", async () => {
    setup({ pages: [[{ actingUserId: "other" }, { installationId: "inst" }]] });
    expect(await screen.findByText("unknown")).toBeTruthy();
  });

  it("redirects to the provider when events are not enabled", async () => {
    const { navigate, getEventsProvider } = setup({ useEvents: false });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/providers/p1"));
    expect(getEventsProvider).not.toHaveBeenCalled();
  });

  it("loads more pages and exports every page as provider-events.csv", async () => {
    const { download, getEventsProvider } = setup({
      pages: [[{ actingUserId: "u1" }], [{ actingUserId: "u1" }], [{ actingUserId: "u1" }]],
    });
    fireEvent.click(await screen.findByText("loadMore"));
    await waitFor(() => expect(screen.getAllByText("Pat Admin")).toHaveLength(2));
    fireEvent.click(screen.getByText("exportVerb"));
    await waitFor(() => expect(download).toHaveBeenCalled());
    expect(download.mock.calls[0][0].fileName).toBe("provider-events.csv");
    expect(getEventsProvider).toHaveBeenCalledTimes(3);
  });

  it("shows the invalid-range toast instead of requesting", async () => {
    const { showToast, getEventsProvider } = setup({ formatThrows: true });
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(showToast.mock.calls[0][0].message).toBe("invalidDateRange");
    expect(getEventsProvider).not.toHaveBeenCalled();
  });
});
