import { fireEvent, screen } from "@testing-library/react";
import { ReactElement } from "react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ActivityCard } from "./activity-card.react";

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

const base = {
  title: "Title",
  cardMetrics: "5 of 10",
  metricDescription: "Description",
  testId: "card",
};

const render = (ui: ReactElement) => renderWithServices(ui, []);

describe("ActivityCard", () => {
  it("should render title, metric, description and test id", () => {
    render(<ActivityCard {...base} />);

    const root = screen.getByTestId("card");
    expect(root.textContent).toContain("Title");
    expect(root.textContent).toContain("5 of 10");
    expect(root.textContent).toContain("Description");
    expect(root.querySelector("bit-icon")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("should render the icon with its colour class", () => {
    render(<ActivityCard {...base} iconClass="bwi-exclamation-triangle" />);

    const icon = screen.getByTestId("card").querySelector("bit-icon");
    expect(icon).not.toBeNull();
    expect(icon!.outerHTML).toContain("tw-text-muted");
  });

  it("should show the action link and call onActionClick", () => {
    const onActionClick = jest.fn();
    render(<ActivityCard {...base} showActionLink actionText="Go" onActionClick={onActionClick} />);

    fireEvent.click(screen.getByText("Go"));

    expect(onActionClick).toHaveBeenCalledTimes(1);
  });

  it("should show the button instead of the link when buttonText is set", () => {
    const onButtonClick = jest.fn();
    render(
      <ActivityCard
        {...base}
        showActionLink
        actionText="Go"
        buttonText="Review"
        onButtonClick={onButtonClick}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Go")).toBeNull();
  });
});
