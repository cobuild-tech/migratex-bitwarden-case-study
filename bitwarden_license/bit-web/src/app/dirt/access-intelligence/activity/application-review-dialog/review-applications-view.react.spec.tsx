import { fireEvent, screen } from "@testing-library/react";

import { mockComputedStyle } from "../../onboarding/dialog-test-utils.react";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ReviewApplication, ReviewApplicationsView } from "./review-applications-view.react";

const app = (applicationName: string, atRisk = 1) =>
  ({
    applicationName,
    atRiskPasswordCount: atRisk,
    passwordCount: 5,
    atRiskMemberCount: 2,
    iconCipher: undefined,
  }) as unknown as ReviewApplication;

describe("ReviewApplicationsView (React)", () => {
  beforeEach(() => mockComputedStyle());
  afterEach(() => jest.restoreAllMocks());

  const setup = (selected: string[] = []) => {
    const onToggleSelection = jest.fn();
    const onToggleAll = jest.fn();
    renderWithServices(
      <ReviewApplicationsView
        applications={[app("alpha.com"), app("beta.com", 3)]}
        selectedApplications={new Set(selected)}
        onToggleSelection={onToggleSelection}
        onToggleAll={onToggleAll}
      />,
      [],
    );
    return { onToggleSelection, onToggleAll };
  };

  it("renders a row per application with counts", () => {
    setup();
    expect(screen.getByTestId("review-applications-view")).not.toBeNull();
    expect(screen.getByText("alpha.com")).not.toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("3")).not.toBeNull();
  });

  it("emits toggle selection and toggle all", () => {
    const { onToggleSelection, onToggleAll } = setup(["alpha.com"]);
    fireEvent.click(screen.getByRole("button", { name: "unselectApplication" }));
    expect(onToggleSelection).toHaveBeenCalledWith("alpha.com");
    fireEvent.click(screen.getByRole("button", { name: "selectAll" }));
    expect(onToggleAll).toHaveBeenCalled();
  });

  it("filters by search and computes select-all over the filtered list", () => {
    setup(["alpha.com"]);
    fireEvent.change(screen.getByPlaceholderText("searchApps"), { target: { value: "ALP" } });
    expect(screen.queryByText("beta.com")).toBeNull();
    expect(screen.getByRole("button", { name: "unselectAll" })).not.toBeNull();
  });
});
