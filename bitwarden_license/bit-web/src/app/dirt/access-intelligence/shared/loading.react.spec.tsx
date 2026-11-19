import { screen } from "@testing-library/react";

import { ReportProgress } from "@bitwarden/bit-common/dirt/reports/risk-insights";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { PageLoading } from "./page-loading.react";
import { ReportLoading } from "./report-loading.react";

// apps/web/test.setup.ts stubs getComputedStyle as `display: none`; role queries need a visible one.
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

describe("ReportLoading", () => {
  it("should default to the fetching-members step", () => {
    renderWithServices(<ReportLoading />, []);

    expect(screen.getByText("reviewingMemberData")).not.toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("20");
  });

  it.each([
    [ReportProgress.AnalyzingPasswords, "analyzingPasswords", "40"],
    [ReportProgress.Saving, "compilingInsightsProgress", "95"],
    [ReportProgress.Complete, "reportGenerationDone", "100"],
  ])("should show step %s", (step, message, value) => {
    renderWithServices(<ReportLoading progressStep={step} />, []);

    expect(screen.getByText(message)).not.toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(value);
  });
});

describe("PageLoading", () => {
  it("should announce loading and render 4 card skeletons", () => {
    const { container } = renderWithServices(<PageLoading />, []);

    expect(screen.getByRole("status").textContent).toContain("loading");
    expect(container.querySelectorAll("li bit-card")).toHaveLength(4);
  });
});
