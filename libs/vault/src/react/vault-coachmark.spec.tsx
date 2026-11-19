import { Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { act, fireEvent } from "@testing-library/react";

import { CoachmarkService } from "../components/coachmark/coachmark.service";

import { buttonNamed, renderWithServices } from "./spec-kit";
import { useCoachmarkAnchor } from "./vault-coachmark";

const current = signal(1);
const total = signal(2);
const activeStepId = signal<string | null>(null);
const service = {
  currentStepNumber: current,
  totalSteps: total,
  activeStepId,
  getStepTitle: () => "stepTitle",
  getStepDescription: () => "stepDescription",
  getStepLearnMoreUrl: jest.fn((): string | undefined => undefined),
  getStepPosition: () => "below-center",
  nextStep: jest.fn().mockResolvedValue(undefined),
  previousStep: jest.fn().mockResolvedValue(undefined),
  completeTour: jest.fn().mockResolvedValue(undefined),
};

function Probe() {
  const anchor = useCoachmarkAnchor("importData");
  return <span data-open={String(anchor.open)} data-position={anchor.position} />;
}
const probe = () => document.querySelector("span[data-open]")!;

function setup() {
  return renderWithServices(<Probe />, [
    [CoachmarkService, service as never],
    [Injector, TestBed.inject(Injector)],
  ]);
}

describe("VaultCoachmark", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    current.set(1);
    total.set(2);
    activeStepId.set(null);
  });

  it("opens with the tour's active step and takes the step position", () => {
    setup();
    expect(probe().getAttribute("data-open")).toBe("false");
    expect(probe().getAttribute("data-position")).toBe("below-center");
    act(() => {
      activeStepId.set("importData");
      TestBed.tick();
    });
    expect(probe().getAttribute("data-open")).toBe("true");
    act(() => {
      activeStepId.set("addItem");
      TestBed.tick();
    });
    expect(probe().getAttribute("data-open")).toBe("false");
  });
});

describe("VaultCoachmark content", () => {
  // The popover renders only inside an open PopoverAnchor; render it through a host that opens it.
  const { PopoverAnchor } = jest.requireActual("@bitwarden/react-components");
  const { VaultCoachmark } = jest.requireActual("./vault-coachmark");

  function Host() {
    return (
      <PopoverAnchor
        popover={<VaultCoachmark stepId="importData" />}
        open
        onOpenChange={() => {}}
        host={null}
      >
        <button type="button">anchor</button>
      </PopoverAnchor>
    );
  }

  const render = () =>
    renderWithServices(<Host />, [
      [CoachmarkService, service as never],
      [Injector, TestBed.inject(Injector)],
    ]);

  beforeEach(() => {
    jest.clearAllMocks();
    current.set(1);
    total.set(2);
  });

  it("offers next on a step that is not the last, and no back on the first", async () => {
    render();
    await act(async () => {});
    expect(document.body.textContent).toContain("stepTitle");
    expect(document.body.textContent).toContain("stepDescription");
    expect(document.body.textContent).not.toContain("back");
    fireEvent.click(buttonNamed("next"));
    expect(service.nextStep).toHaveBeenCalledTimes(1);
  });

  it("offers done on the last step, and back after the first", async () => {
    current.set(2);
    render();
    await act(async () => {});
    fireEvent.click(buttonNamed("done"));
    expect(service.nextStep).toHaveBeenCalledTimes(1);
    fireEvent.click(buttonNamed("back"));
    expect(service.previousStep).toHaveBeenCalledTimes(1);
  });

  it("shows a learn more link when the step has one", async () => {
    service.getStepLearnMoreUrl.mockReturnValue("https://bitwarden.com/help");
    render();
    await act(async () => {});
    const link = document.querySelector('a[href="https://bitwarden.com/help"]');
    expect(link?.getAttribute("target")).toBe("_blank");
  });
});
