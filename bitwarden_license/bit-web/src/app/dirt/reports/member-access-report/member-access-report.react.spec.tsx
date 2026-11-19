import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { of, throwError } from "rxjs";

import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Guid } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";
import {
  EditMemberDialog,
  MemberDialogResult,
  MemberDialogTab,
} from "@bitwarden/web-vault/react/admin-console/members/edit-member-dialog";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { MemberAccessReportPage } from "./member-access-report.react";
import { MemberAccessReportService } from "./services/member-access-report.service";
import { MemberAccessExportItem } from "./view/member-access-export.view";
import { MemberAccessReportView } from "./view/member-access-report.view";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({
    title,
    breadcrumbs,
    children,
  }: {
    title: string;
    breadcrumbs: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <header>
      {title}
      {breadcrumbs}
      {children}
    </header>
  ),
}));

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

function member(overrides: Partial<MemberAccessReportView> = {}): MemberAccessReportView {
  return {
    userGuid: "org-user-1" as Guid,
    name: "Alice Example",
    email: "alice@example.com",
    avatarColor: "#175ddc",
    collectionsCount: 2,
    groupsCount: 3,
    itemsCount: 4,
    usesKeyConnector: false,
    userIdFromOrgUser: "user-1",
    ...overrides,
  };
}

function setup({
  rows = [member()],
  reportError,
  metadataError,
  dialogResult,
}: {
  rows?: MemberAccessReportView[];
  reportError?: Error;
  metadataError?: Error;
  dialogResult?: MemberDialogResult;
} = {}) {
  const generateMemberAccessReportViewV2 = reportError
    ? jest.fn().mockRejectedValue(reportError)
    : jest.fn().mockResolvedValue(rows);
  const exportItems: MemberAccessExportItem[] = [];
  const generateUserReportExportItemsV2 = jest.fn().mockResolvedValue(exportItems);
  const download = jest.fn();
  const open = jest.fn(() => ({ closed: of(dialogResult) }));
  const error = jest.fn();
  const warning = jest.fn();
  const showToast = jest.fn();

  renderWithServices(
    createElement(MemberAccessReportPage),
    [
      [
        MemberAccessReportService,
        { generateMemberAccessReportViewV2, generateUserReportExportItemsV2 },
      ],
      [
        OrganizationMetadataServiceAbstraction,
        {
          getOrganizationMetadata$: () =>
            metadataError
              ? throwError(() => metadataError)
              : of({ isOnSecretsManagerStandalone: true }),
        },
      ],
      [FileDownloadService, { download }],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
      [DialogService, { open }],
      [LogService, { error, warning }],
      [ToastService, { showToast }],
    ],
    {},
    { organizationId: "org-1" },
  );

  return {
    generateMemberAccessReportViewV2,
    generateUserReportExportItemsV2,
    download,
    open,
    error,
    warning,
    showToast,
  };
}

describe("MemberAccessReportPage", () => {
  it("loads and renders member access counts with report breadcrumbs", async () => {
    const { generateMemberAccessReportViewV2 } = setup();

    expect(await screen.findByRole("button", { name: "Alice Example" })).toBeTruthy();
    expect(generateMemberAccessReportViewV2).toHaveBeenCalledWith("org-1");
    expect(screen.getByText("alice@example.com")).toBeTruthy();
    const row = screen.getByRole("button", { name: "Alice Example" }).closest("tr");
    expect(row).not.toBeNull();
    expect(within(row!).getByText("2")).toBeTruthy();
    expect(within(row!).getByText("3")).toBeTruthy();
    expect(within(row!).getByText("4")).toBeTruthy();
    expect(screen.getByRole("link", { name: "reports" }).getAttribute("href")).toBe(
      "#/organizations/org-1/reporting/reports",
    );
  });

  it("filters after the same 200ms debounce and keeps sortable count columns", async () => {
    setup({
      rows: [
        member(),
        member({
          userGuid: "org-user-2" as Guid,
          name: "Bob Example",
          email: "bob@example.com",
          groupsCount: 1,
        }),
      ],
    });
    await screen.findByRole("button", { name: "Bob Example" });

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bob@" } });
    await waitFor(
      () => expect(screen.queryByRole("button", { name: "Alice Example" })).toBeNull(),
      { timeout: 1000 },
    );
    expect(screen.getByRole("button", { name: "Bob Example" })).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    await screen.findByRole("button", { name: "Alice Example" });
    fireEvent.click(screen.getByRole("button", { name: "groups" }));
    const names = screen
      .getAllByRole("button", { name: /Example/ })
      .map((item) => item.textContent);
    expect(names).toEqual(["Bob Example", "Alice Example"]);
  });

  it("exports the shared service data through the existing CSV download contract", async () => {
    const { generateUserReportExportItemsV2, download } = setup();
    await screen.findByRole("button", { name: "exportVerb" });

    fireEvent.click(screen.getByRole("button", { name: "exportVerb" }));

    await waitFor(() => expect(generateUserReportExportItemsV2).toHaveBeenCalledWith("org-1"));
    expect(download).toHaveBeenCalledWith({
      fileName: expect.stringContaining("member-access"),
      blobData: expect.any(String),
      blobOptions: { type: "text/plain" },
    });
  });

  it("opens the React edit-member dialog and reloads after a mutating result", async () => {
    const { open, generateMemberAccessReportViewV2 } = setup({
      dialogResult: MemberDialogResult.Saved,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Alice Example" }));

    expect(open).toHaveBeenCalledWith(EditMemberDialog, {
      data: {
        kind: "Edit",
        name: "Alice Example",
        profileName: "Alice Example",
        email: "alice@example.com",
        organizationId: "org-1",
        organizationUserId: "org-user-1",
        usesKeyConnector: false,
        isOnSecretsManagerStandalone: true,
        initialTab: MemberDialogTab.Details,
      },
    });
    await waitFor(() => expect(generateMemberAccessReportViewV2).toHaveBeenCalledTimes(2));
  });

  it("does not reload when the edit-member dialog is canceled", async () => {
    const { generateMemberAccessReportViewV2 } = setup({
      dialogResult: MemberDialogResult.Canceled,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Alice Example" }));

    await waitFor(() => expect(generateMemberAccessReportViewV2).toHaveBeenCalledTimes(1));
  });

  it("logs billing metadata failures, uses the fallback, and still loads the report", async () => {
    const metadataError = new Error("billing unavailable");
    const { warning, open } = setup({
      metadataError,
      dialogResult: MemberDialogResult.Canceled,
    });

    fireEvent.click(await screen.findByRole("button", { name: "Alice Example" }));
    expect(warning).toHaveBeenCalledWith(
      "[MemberAccessReportComponent] Failed to load billing metadata, using defaults",
      metadataError,
    );
    expect(open).toHaveBeenCalledWith(
      EditMemberDialog,
      expect.objectContaining({
        data: expect.objectContaining({ isOnSecretsManagerStandalone: false }),
      }),
    );
  });

  it("logs report failures, shows the translated error toast, and leaves an empty table", async () => {
    const reportError = new Error("report unavailable");
    const { error, showToast } = setup({ reportError });

    await screen.findByRole("button", { name: "exportVerb" });
    expect(error).toHaveBeenCalledWith(
      "[MemberAccessReportComponent] Failed to load member access report",
      reportError,
    );
    expect(showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "",
      message: "memberAccessReportLoadError",
    });
    expect(screen.queryByRole("button", { name: "Alice Example" })).toBeNull();
  });
});
