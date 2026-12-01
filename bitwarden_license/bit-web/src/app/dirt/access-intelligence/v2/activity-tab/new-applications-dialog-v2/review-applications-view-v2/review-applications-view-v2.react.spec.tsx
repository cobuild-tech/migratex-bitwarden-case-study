import { fireEvent, screen } from "@testing-library/react";

import { createReport } from "@bitwarden/bit-common/dirt/reports/risk-insights/testing/test-helpers";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { mockComputedStyle } from "../../../../onboarding/dialog-test-utils.react";

import { ReviewApplicationsViewV2 } from "./review-applications-view-v2.react";

describe("ReviewApplicationsViewV2 (React)", () => {
  beforeEach(() => mockComputedStyle());
  afterEach(() => jest.restoreAllMocks());

  const apps = [
    createReport("github.com", { u1: true }, { c1: true, c2: false }),
    createReport("gitlab.com", {}, { c3: false }),
  ];

  const setup = (selected = new Set<string>()) => {
    const onToggleSelection = jest.fn();
    const onToggleAll = jest.fn();
    renderWithServices(
      <ReviewApplicationsViewV2
        applications={apps}
        selectedApplications={selected}
        onToggleSelection={onToggleSelection}
        onToggleAll={onToggleAll}
      />,
      [],
    );
    return { onToggleSelection, onToggleAll };
  };

  it("renders a row per application with its counts", () => {
    setup();
    expect(screen.getByText("github.com")).not.toBeNull();
    expect(screen.getByText("gitlab.com")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "selectApplication" })).toHaveLength(2);
  });

  it("emits toggleSelection and toggleAll", () => {
    const { onToggleSelection, onToggleAll } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "selectApplication" })[1]);
    expect(onToggleSelection).toHaveBeenCalledWith("gitlab.com");
    fireEvent.click(screen.getByRole("button", { name: "selectAll" }));
    expect(onToggleAll).toHaveBeenCalled();
  });

  it("select-all reflects the filtered list", () => {
    setup(new Set(["github.com"]));
    expect(screen.getByRole("button", { name: "selectAll" })).not.toBeNull();
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "HUB" } });
    expect(screen.queryByText("gitlab.com")).toBeNull();
    expect(screen.getByRole("button", { name: "unselectAll" })).not.toBeNull();
  });

  it("search with no match shows no rows and select-all stays unselected", () => {
    setup(new Set(["github.com", "gitlab.com"]));
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "nomatch" } });
    expect(screen.queryByText("github.com")).toBeNull();
    expect(screen.queryByText("gitlab.com")).toBeNull();
    expect(screen.getByRole("button", { name: "selectAll" })).not.toBeNull();
  });
});
