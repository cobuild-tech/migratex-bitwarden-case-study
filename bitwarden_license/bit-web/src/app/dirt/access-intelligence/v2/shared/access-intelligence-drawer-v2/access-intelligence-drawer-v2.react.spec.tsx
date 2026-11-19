import { fireEvent, screen } from "@testing-library/react";

import { DrawerType } from "@bitwarden/bit-common/dirt/access-intelligence/services";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/logging";

import { mockComputedStyle, renderDialog } from "../../../onboarding/dialog-test-utils.react";
import { DrawerContentData } from "../../models/drawer-content-data.types";

import { AccessIntelligenceDrawerV2 } from "./access-intelligence-drawer-v2.react";

beforeAll(mockComputedStyle);

const members = [
  { email: "a@x.com", atRiskApplicationCount: 2 },
  { email: "b@x.com", atRiskApplicationCount: 1 },
];
const applications = [{ applicationName: "a.com", atRiskPasswordCount: 3 }];

const setup = (data: DrawerContentData) => {
  const download = jest.fn();
  const error = jest.fn();
  renderDialog(AccessIntelligenceDrawerV2, data, [
    [FileDownloadService, { download }],
    [LogService, { error }],
  ]);
  return { download, error };
};

const clickDownload = () => fireEvent.click(screen.getByRole("button", { name: "downloadCSV" }));

describe("AccessIntelligenceDrawerV2", () => {
  it.each([DrawerType.OrgAtRiskMembers, DrawerType.CriticalAtRiskMembers] as const)(
    "%s: renders members and downloads CSV with member data",
    (type) => {
      const { download } = setup({ type, members });
      expect(screen.getByText("atRiskMembersWithCount:2")).not.toBeNull();
      clickDownload();
      const arg = download.mock.calls[0][0];
      expect(arg.fileName).toContain("at-risk-members");
      expect(arg.blobData).toContain("b@x.com");
      expect(arg.blobOptions).toEqual({ type: "text/plain" });
    },
  );

  it.each([DrawerType.OrgAtRiskApps, DrawerType.CriticalAtRiskApps] as const)(
    "%s: renders apps and downloads CSV with app data",
    (type) => {
      const { download } = setup({ type, applications });
      expect(screen.getByText("atRiskApplicationsWithCount:1")).not.toBeNull();
      clickDownload();
      const arg = download.mock.calls[0][0];
      expect(arg.fileName).toContain("at-risk-applications");
      expect(arg.blobData).toContain("a.com");
    },
  );

  it("AppAtRiskMembers: application view, no download", () => {
    setup({ type: DrawerType.AppAtRiskMembers, applicationName: "a.com", members });
    expect(screen.getByText("atRiskMembersDescriptionWithApp:a.com")).not.toBeNull();
    expect(screen.getByText("b@x.com")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "downloadCSV" })).toBeNull();
  });

  it("empty lists: 'none' descriptions and no download link", () => {
    setup({ type: DrawerType.OrgAtRiskMembers, members: [] });
    expect(screen.getByText("atRiskMembersDescriptionNone")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "downloadCSV" })).toBeNull();
  });

  it("logs and does not throw when download fails", () => {
    const { download, error } = setup({ type: DrawerType.OrgAtRiskApps, applications });
    download.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(clickDownload).not.toThrow();
    expect(error).toHaveBeenCalledWith(
      "Failed to download at-risk applications",
      expect.any(Error),
    );
  });
});
