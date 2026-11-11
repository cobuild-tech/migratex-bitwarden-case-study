import { fireEvent, screen } from "@testing-library/react";
import { of } from "rxjs";

import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService, ToastService } from "@bitwarden/components";
import { DialogService as ReactDialogService } from "@bitwarden/react-components";

import { openEntityEventsDialog } from "../../app/dirt/event-logs/components/entity-events/entity-events.component";
import {
  EventService,
  MEMBER_EVENTS_HREF_PREFIX,
  SEND_EVENTS_HREF_PREFIX,
} from "../../app/dirt/event-logs/services/event.service";
import { EventExportService } from "../../app/tools/event-export";

import { OrganizationEventsPage } from "./organization-events";
import { renderReport } from "./report-test-utils";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("../../app/dirt/event-logs/components/entity-events/entity-events.component", () => ({
  openEntityEventsDialog: jest.fn(),
}));
jest.mock("../billing/change-plan-dialog", () => ({
  ChangePlanDialogResultType: { Closed: "closed", Submitted: "submitted" },
  openReactChangePlanDialog: jest.fn(),
}));

/**
 * Ported from events.component.spec.ts "interactive id clicks open a dialog in place". Angular
 * calls `onEventMessageClick` / `memberNameClicked` directly; here the rendered event row is
 * clicked. The helper-level cases of that spec live in unit15-packages-5-6.spec.tsx.
 */
describe("OrganizationEventsPage interactive id clicks open a dialog in place", () => {
  const openDialog = openEntityEventsDialog as jest.Mock;

  async function setup() {
    openDialog.mockClear();
    const response = (over: Record<string, unknown>) => ({
      date: "2024-01-01T00:00:00Z",
      ipAddress: "1.1.1.1",
      ...over,
    });
    const events = [
      response({ type: EventType.Cipher_Created, actingUserId: "creator-user-id", id: "send" }),
      response({ type: EventType.Cipher_Created, actingUserId: "creator-user-id", id: "member" }),
      response({ type: EventType.Cipher_Created, actingUserId: "creator-user-id", id: "unknown" }),
      response({
        type: EventType.Send_Accessed_Text,
        actingUserId: "member-user-id",
        id: "access",
      }),
    ];
    const messages: Record<string, string> = {
      send: `Edited Send <a href="${SEND_EVENTS_HREF_PREFIX}send-123"><code>send-123</code></a>`,
      member: `Created by <a href="${MEMBER_EVENTS_HREF_PREFIX}member-user-id"><code>member-id</code></a>`,
      unknown: `Created by <a href="${MEMBER_EVENTS_HREF_PREFIX}unknown-id"><code>unknown-id</code></a>`,
      access: "Accessed Send",
    };
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user" }) }],
      [
        OrganizationService,
        {
          organizations$: () =>
            of([
              {
                id: "org-1",
                name: "Org",
                useEvents: true,
                canAccessSecretsManager: false,
                providerId: null,
              },
            ]),
        },
      ],
      [
        ApiService,
        {
          getEventsOrganization: jest.fn(async () => ({ data: events, continuationToken: null })),
        },
      ],
      [
        OrganizationUserApiService,
        {
          getAllMiniUserDetails: jest.fn(async () => ({
            data: [
              {
                userId: "member-user-id",
                id: "org-user-1",
                name: "Jack Smith",
                email: "jack@org.com",
              },
              {
                userId: "creator-user-id",
                id: "org-user-2",
                name: "Pat Owner",
                email: "pat@org.com",
              },
            ],
          })),
        },
      ],
      [OrganizationApiServiceAbstraction, { getSubscription: jest.fn() }],
      [ProviderService, { get$: jest.fn() }],
      [
        EventService,
        {
          getDefaultDateFilters: () => ["2024-01-01T00:00", "2024-01-02T00:00"],
          formatDateFilters: () => ["start", "end"],
          getEventInfo: jest.fn(async (r: { id: string }) => ({
            message: messages[r.id],
            humanReadableMessage: messages[r.id],
            appIcon: "bwi-globe",
            appName: "Web",
          })),
        },
      ],
      [EventExportService, {}],
      [FileDownloadService, {}],
      [ToastService, { showToast: jest.fn() }],
      [DialogService, {}],
      [ReactDialogService, {}],
      [LogService, { error: jest.fn(), warning: jest.fn() }],
    ]);
    const view = renderReport(<OrganizationEventsPage />, services, {
      params: { organizationId: "org-1" },
    });
    await screen.findByText("send-123");
    return view;
  }

  it("opens a Send-scoped events dialog when a Send id is clicked (and does NOT navigate)", async () => {
    const { navigate } = await setup();
    fireEvent.click(screen.getByText("send-123"));
    expect(openDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ entity: "send", entityId: "send-123" }),
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("opens the member dialog and navigates to Members when a creator id is clicked", async () => {
    const { navigate } = await setup();
    fireEvent.click(screen.getByText("member-id"));
    expect(openDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ entity: "user", entityId: "org-user-1", showUser: true }),
      }),
    );
    expect(navigate).toHaveBeenCalledWith("/organizations/org-1/members");
  });

  it("opens the member dialog and navigates to Members when a member name is clicked", async () => {
    const { navigate } = await setup();
    fireEvent.click(screen.getByText("Jack Smith"));
    expect(openDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ entity: "user", entityId: "org-user-1" }),
      }),
    );
    expect(navigate).toHaveBeenCalledWith("/organizations/org-1/members");
  });

  it("does nothing when the clicked user id does not resolve to a member", async () => {
    const { navigate } = await setup();
    fireEvent.click(screen.getByText("unknown-id"));
    expect(openDialog).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
