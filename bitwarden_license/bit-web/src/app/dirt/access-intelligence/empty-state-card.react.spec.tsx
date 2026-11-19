import { fireEvent, screen } from "@testing-library/react";
import { ReactElement } from "react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { EmptyStateCard } from "./empty-state-card.react";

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

const render = (ui: ReactElement) => renderWithServices(ui, []);

describe("EmptyStateCard", () => {
  it("should render title, description and numbered benefits", () => {
    render(
      <EmptyStateCard
        title="Title"
        description="Desc"
        benefits={[
          ["One", "First"],
          ["Two", "Second"],
        ]}
      />,
    );

    expect(screen.getByText("Title")).not.toBeNull();
    expect(screen.getByText("Desc")).not.toBeNull();
    const list = screen.getByTestId("benefits-list");
    expect(list.textContent).toContain("1OneFirst2TwoSecond");
  });

  it("should hide button unless both text and action are given", () => {
    const { unmount } = render(<EmptyStateCard title="T" buttonText="Go" />);
    expect(screen.queryByRole("button")).toBeNull();
    unmount();

    const action = jest.fn();
    render(<EmptyStateCard title="T" buttonText="Go" buttonAction={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(action).toHaveBeenCalledTimes(1);
  });

  it("should render the video in both media containers", () => {
    render(<EmptyStateCard title="T" videoSrc="/v.mp4" />);

    expect(screen.getByTestId("media-container-desktop").querySelector("video")).not.toBeNull();
    expect(screen.getByTestId("media-container-mobile").querySelector("video")).not.toBeNull();
  });

  it("should render no media containers without video or icon", () => {
    render(<EmptyStateCard title="T" />);

    expect(screen.queryByTestId("media-container-desktop")).toBeNull();
  });

  it("should warn when the title is missing", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    render(<EmptyStateCard />);

    expect(warn).toHaveBeenCalledWith(
      "EmptyStateCardComponent: title is required for proper display",
    );
    warn.mockRestore();
  });
});
