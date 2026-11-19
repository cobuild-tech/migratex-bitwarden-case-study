import { screen } from "@testing-library/react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { renderWithServices } from "../billing/billing-test-utils";

import { Onboarding, OnboardingTask } from "./onboarding";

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

function renderTasks(completed: boolean[]) {
  return renderWithServices(
    <Onboarding title="Get started" onDismiss={jest.fn()}>
      {completed.map((done, i) => (
        <OnboardingTask key={i} title={`Task ${i}`} completed={done} ctaText="Go" />
      ))}
    </Onboarding>,
    [[I18nService, { t: (key: string, ...args: unknown[]) => [key, ...args].join(" ") }]],
  );
}

const expanded = () =>
  screen.getByRole("button", { name: /Get started/ }).getAttribute("aria-expanded");

// Ported from onboarding.component.spec.ts ("ngAfterContentInit default open state").
describe("Onboarding default open state", () => {
  it("opens when zero tasks are complete", () => {
    renderTasks([false, false, false]);
    expect(expanded()).toBe("true");
  });
  it("opens when exactly one task is complete", () => {
    renderTasks([true, false, false]);
    expect(expanded()).toBe("true");
  });
  it("collapses when two tasks are complete", () => {
    renderTasks([true, true, false]);
    expect(expanded()).toBe("false");
  });
  it("collapses when all tasks are complete", () => {
    renderTasks([true, true, true]);
    expect(expanded()).toBe("false");
    expect(screen.getByText("onboardingTasksComplete 3 3")).toBeTruthy();
  });
});
