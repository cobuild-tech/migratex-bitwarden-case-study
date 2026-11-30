import { Injector } from "@angular/core";
import { act, fireEvent, screen } from "@testing-library/react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { PopoverAnchor } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { AccessIntelligenceCoachmarkStepId } from "./access-intelligence-coachmark-step";
import { AccessIntelligenceCoachmark } from "./access-intelligence-coachmark.react";
import { AccessIntelligenceCoachmarkService } from "./access-intelligence-coachmark.service";
import { mockComputedStyle } from "./dialog-test-utils.react";
import { OnboardingService } from "./services/onboarding.service";

let testInjector: TestInjector;

const Step = AccessIntelligenceCoachmarkStepId;

async function setup(stepId: AccessIntelligenceCoachmarkStepId) {
  mockComputedStyle();
  const onboarding = {
    isAICoachmarkTourCompleted: jest.fn().mockResolvedValue(false),
    setAICoachmarkTourCompleted: jest.fn().mockResolvedValue(undefined),
  };
  testInjector = new TestInjector([
    AccessIntelligenceCoachmarkService,
    { provide: OnboardingService, useValue: onboarding },
    { provide: I18nService, useValue: { t: (key: string) => key } },
  ]);
  const service = testInjector.get(AccessIntelligenceCoachmarkService);
  await service.startTour("org" as OrganizationId);
  service.activeStepId.set(stepId);

  function Host() {
    return (
      <PopoverAnchor
        popover={<AccessIntelligenceCoachmark stepId={stepId} />}
        open={true}
        onOpenChange={() => {}}
      >
        <div>anchor</div>
      </PopoverAnchor>
    );
  }
  renderWithServices(<Host />, [
    [AccessIntelligenceCoachmarkService, service],
    [Injector, testInjector.injector],
  ]);
  await act(async () => testInjector.flushEffects());
  return { service, onboarding };
}

describe("AccessIntelligenceCoachmark", () => {
  afterEach(() => jest.restoreAllMocks());

  it("shows the step title, description, learn-more link and indicator", async () => {
    await setup(Step.MonitorActivity);
    expect(screen.getByRole("dialog", { name: "aiCoachmarkMonitorActivityTitle" })).not.toBeNull();
    expect(screen.getByText("aiCoachmarkMonitorActivityDescription")).not.toBeNull();
    const link = screen.getByRole("link", { name: /learnMore/ });
    expect(link.getAttribute("href")).toBe(
      "https://bitwarden.com/help/access-intelligence/#activity",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("coachmarkStepIndicator:1:5")).not.toBeNull();
  });

  it("hides back on the first step and moves to the next step", async () => {
    const { service } = await setup(Step.MonitorActivity);
    expect(screen.queryByRole("button", { name: "back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "next" }));
    await act(async () => testInjector.flushEffects());
    expect(service.activeStepId()).toBe(Step.PrioritizeRisks);
  });

  it("shows back after the first step and steps back", async () => {
    const { service } = await setup(Step.CriticalApplications);
    expect(screen.getByText("coachmarkStepIndicator:3:5")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    await act(async () => testInjector.flushEffects());
    expect(service.activeStepId()).toBe(Step.PrioritizeRisks);
  });

  it("shows done on the last step and completes the tour", async () => {
    const { service, onboarding } = await setup(Step.RunReport);
    fireEvent.click(screen.getByRole("button", { name: "done" }));
    await act(async () => testInjector.flushEffects());
    expect(service.isRunning()).toBe(false);
    expect(onboarding.setAICoachmarkTourCompleted).toHaveBeenCalled();
  });

  it("the close button skips the tour", async () => {
    const { service, onboarding } = await setup(Step.HelpMembers);
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    await act(async () => testInjector.flushEffects());
    expect(service.isRunning()).toBe(false);
    expect(onboarding.setAICoachmarkTourCompleted).toHaveBeenCalled();
  });
});
