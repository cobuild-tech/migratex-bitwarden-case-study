import { fireEvent, screen, waitFor } from "@testing-library/react";

import { OrganizationId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/logging";

import { mockComputedStyle, renderDialog } from "./dialog-test-utils.react";
import { NewAdminWelcomeDialog, showNewAdminWelcomeDialog } from "./new-admin-welcome-dialog.react";
import { OnboardingService } from "./services/onboarding.service";

const organizationId = "test-org-id" as OrganizationId;

function setup() {
  mockComputedStyle();
  const onboarding = {
    setNewAdminWelcomeDialogAcknowledged: jest.fn().mockResolvedValue(undefined),
  };
  // OnboardingService is route-scoped, so it travels in the dialog data (not the locator).
  const result = renderDialog(
    NewAdminWelcomeDialog,
    { organizationId, onboardingService: onboarding as unknown as OnboardingService },
    [],
  );
  return { ...result, onboarding };
}

const button = (id: string) => screen.queryByTestId(id);
const selectedTab = () =>
  screen
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-selected") === "true")!
    .getAttribute("aria-label");

describe("NewAdminWelcomeDialog", () => {
  afterEach(() => jest.restoreAllMocks());

  it("starts on the first slide with skip and next", () => {
    setup();
    expect(screen.getByRole("heading", { name: "yourEntireOrgsSecurityInOneView" })).not.toBeNull();
    expect(button("skip-btn")).not.toBeNull();
    expect(button("next-btn")).not.toBeNull();
    expect(button("back-btn")).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByLabelText("back")).toBeNull(); // hideArrows
  });

  it("next/back move between slides and swap the buttons", () => {
    setup();
    fireEvent.click(button("next-btn")!);
    expect(selectedTab()).toBe("youSetThePrioritiesWeSurfaceTheRisks");
    expect(button("back-btn")).not.toBeNull();
    fireEvent.click(button("back-btn")!);
    expect(button("skip-btn")).not.toBeNull();
  });

  it("the last slide (index 3) shows import data", () => {
    setup();
    fireEvent.click(screen.getAllByRole("tab")[3]);
    expect(selectedTab()).toBe("importYourOrgDataToGetStarted");
    expect(button("import-btn")).not.toBeNull();
    expect(button("next-btn")).toBeNull();
  });

  it("skip acknowledges and closes", async () => {
    const { onboarding, ref } = setup();
    fireEvent.click(button("skip-btn")!);
    await waitFor(() => expect(ref.close).toHaveBeenCalledTimes(1));
    expect(onboarding.setNewAdminWelcomeDialogAcknowledged).toHaveBeenCalledTimes(1);
  });

  it("import acknowledges, closes, then navigates to the org import page", async () => {
    const { onboarding, ref, navigate } = setup();
    const order: string[] = [];
    ref.close.mockImplementation(async () => order.push("close"));
    navigate.mockImplementation(async () => order.push("navigate"));
    fireEvent.click(screen.getAllByRole("tab")[3]);
    fireEvent.click(button("import-btn")!);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(onboarding.setNewAdminWelcomeDialogAcknowledged).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      ["/organizations", organizationId, "settings", "tools", "import"],
      { queryParams: { returnTo: "access-intelligence" } },
    );
    expect(order).toEqual(["close", "navigate"]);
  });
});

describe("showNewAdminWelcomeDialog", () => {
  const logger = { info: jest.fn() } as unknown as LogService;

  it("skips when already acknowledged", async () => {
    const open = jest.fn();
    const onboarding = { isNewAdminWelcomeDialogAcknowledged: jest.fn().mockResolvedValue(true) };
    const ref = await showNewAdminWelcomeDialog(
      { open } as never,
      onboarding as never,
      logger,
      organizationId,
    );
    expect(ref).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens 600px wide, not closable, with the org id", async () => {
    const open = jest.fn().mockReturnValue("ref");
    const onboarding = { isNewAdminWelcomeDialogAcknowledged: jest.fn().mockResolvedValue(false) };
    const ref = await showNewAdminWelcomeDialog(
      { open } as never,
      onboarding as never,
      logger,
      organizationId,
    );
    expect(ref).toBe("ref");
    expect(open).toHaveBeenCalledWith(NewAdminWelcomeDialog, {
      data: { organizationId, onboardingService: onboarding },
      width: "600px",
      disableClose: true,
    });
  });
});
