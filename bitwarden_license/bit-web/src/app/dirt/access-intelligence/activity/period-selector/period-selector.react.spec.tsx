import { fireEvent, screen } from "@testing-library/react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { PeriodSelector } from "./period-selector.react";
import { TimePeriod } from "./period-selector.types";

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

function setup() {
  const onChange = jest.fn();
  renderWithServices(<PeriodSelector onSelectedPeriodChange={onChange} />, []);
  const trigger = screen.getByRole("button", { name: "timePeriod" });
  return { onChange, trigger };
}

describe("PeriodSelector", () => {
  it("should default to the past month", () => {
    const { trigger } = setup();

    expect(trigger.textContent).toContain("pastMonth");
  });

  it("should list the 5 periods in order with translated labels", () => {
    const { trigger } = setup();

    fireEvent.click(trigger);

    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "pastMonth",
      "past3Months",
      "past6Months",
      "pastYear",
      "allTime",
    ]);
    expect(screen.getByRole("menu", { name: "timePeriod" })).not.toBeNull();
  });

  it("should mark only the selected period as current", () => {
    const { trigger } = setup();

    fireEvent.click(trigger);

    const current = screen
      .getAllByRole("menuitem")
      .filter((item) => item.getAttribute("aria-current") === "true");
    expect(current.map((item) => item.textContent)).toEqual(["pastMonth"]);
  });

  it("should update the selection and emit the change", () => {
    const { onChange, trigger } = setup();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "past6Months" }));

    expect(onChange).toHaveBeenCalledWith(TimePeriod.Past6Months);
    expect(trigger.textContent).toContain("past6Months");
  });

  it("should update the label when the period changes", () => {
    const { trigger } = setup();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "allTime" }));

    expect(trigger.textContent).toContain("allTime");
  });
});
