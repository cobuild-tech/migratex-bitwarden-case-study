import { fireEvent, screen } from "@testing-library/react";

import { DrawerDetails, DrawerType } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/logging";

import { mockComputedStyle, renderDialog } from "../onboarding/dialog-test-utils.react";

import { RiskInsightsDrawerDialog } from "./risk-insights-drawer-dialog.react";

beforeAll(mockComputedStyle);

const members = [
  { email: "a@x.com", atRiskPasswordCount: 2 },
  { email: "b@x.com", atRiskPasswordCount: 1 },
];
const apps = [{ applicationName: "a.com", atRiskPasswordCount: 3 }];

const setup = (details: Partial<DrawerDetails>) => {
  const download = jest.fn();
  const error = jest.fn();
  const result = renderDialog(RiskInsightsDrawerDialog, { open: true, invokerId: "", ...details }, [
    [FileDownloadService, { download }],
    [LogService, { error }],
  ]);
  return { ...result, download, error };
};

describe("RiskInsightsDrawerDialog", () => {
  it("OrgAtRiskMembers: renders rows and downloads CSV", () => {
    const { download } = setup({
      activeDrawerType: DrawerType.OrgAtRiskMembers,
      atRiskMemberDetails: members,
    } as Partial<DrawerDetails>);
    expect(screen.getByText("atRiskMembersWithCount:2")).not.toBeNull();
    expect(screen.getByTestId("at-risk-row-1").textContent).toBe("b@x.com1");
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    expect(download).toHaveBeenCalledTimes(1);
    const arg = download.mock.calls[0][0];
    expect(arg.fileName).toContain("at-risk-members");
    expect(arg.blobOptions).toEqual({ type: "text/plain" });
    expect(arg.blobData).toContain("a@x.com");
  });

  it("OrgAtRiskMembers empty: no download link, 'none' description", () => {
    setup({
      activeDrawerType: DrawerType.OrgAtRiskMembers,
      atRiskMemberDetails: [],
    } as Partial<DrawerDetails>);
    expect(screen.getByText("atRiskMembersDescriptionNone")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "downloadCSV" })).toBeNull();
  });

  it("AppAtRiskMembers: shows application name and members", () => {
    setup({
      activeDrawerType: DrawerType.AppAtRiskMembers,
      appAtRiskMembers: { applicationName: "a.com", members },
    } as unknown as Partial<DrawerDetails>);
    expect(screen.getByText("a.com")).not.toBeNull();
    expect(screen.getByText("atRiskMembersDescriptionWithApp:a.com")).not.toBeNull();
    expect(screen.getByTestId("at-risk-row-0").textContent).toBe("a@x.com");
  });

  it("OrgAtRiskApps: downloads CSV; skipped when drawer is closed", () => {
    const { download } = setup({
      activeDrawerType: DrawerType.OrgAtRiskApps,
      atRiskAppDetails: apps,
    } as Partial<DrawerDetails>);
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    expect(download.mock.calls[0][0].fileName).toContain("at-risk-applications");
  });

  it("does not download when the drawer is closed", () => {
    const { download } = setup({
      open: false,
      activeDrawerType: DrawerType.OrgAtRiskApps,
      atRiskAppDetails: apps,
    } as Partial<DrawerDetails>);
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    expect(download).not.toHaveBeenCalled();
  });

  it("logs and swallows download errors", () => {
    const { download, error } = setup({
      activeDrawerType: DrawerType.OrgAtRiskMembers,
      atRiskMemberDetails: members,
    } as Partial<DrawerDetails>);
    download.mockImplementation(() => {
      throw new Error("boom");
    });
    fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));
    expect(error).toHaveBeenCalledWith("Failed to download at-risk members", expect.any(Error));
  });

  it("renders nothing for DrawerType.None", () => {
    setup({ activeDrawerType: DrawerType.None } as Partial<DrawerDetails>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
