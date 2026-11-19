import { fireEvent, screen, waitFor } from "@testing-library/react";

import { OrganizationId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/logging";

import { AccessIntelligenceCoachmarkService } from "./access-intelligence-coachmark.service";
import { mockComputedStyle, renderDialog } from "./dialog-test-utils.react";
import { PostImportModalDialog, showPostImportModalDialog } from "./post-import-modal-dialog.react";
import { OnboardingService } from "./services/onboarding.service";

const organizationId = "test-org-id" as OrganizationId;

function setup(ack = jest.fn().mockResolvedValue(undefined)) {
  mockComputedStyle();
  const onboarding = { setPostImportDialogAcknowledged: ack };
  const coachmark = { startTour: jest.fn().mockResolvedValue(undefined) };
  const logger = { error: jest.fn(), info: jest.fn() };
  // Route-scoped services travel in the dialog data (not the locator).
  const result = renderDialog(
    PostImportModalDialog,
    {
      organizationId,
      onboardingService: onboarding as unknown as OnboardingService,
      coachmarkService: coachmark as unknown as AccessIntelligenceCoachmarkService,
    },
    [[LogService, logger]],
  );
  return { ...result, onboarding, coachmark, logger };
}

describe("PostImportModalDialog", () => {
  afterEach(() => jest.restoreAllMocks());

  it("renders the title and both actions", () => {
    setup();
    expect(screen.getByRole("heading", { name: "yourDataIsInLetsPutItToWork" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "skip" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "startTour" })).not.toBeNull();
  });

  it("skip acknowledges and closes", async () => {
    const { onboarding, ref } = setup();
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    await waitFor(() => expect(ref.close).toHaveBeenCalled());
    expect(onboarding.setPostImportDialogAcknowledged).toHaveBeenCalled();
  });

  it("skip logs and stays open when acknowledging fails", async () => {
    const { ref, logger } = setup(jest.fn().mockRejectedValue(new Error("x")));
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    await waitFor(() => expect(logger.error).toHaveBeenCalled());
    expect(ref.close).not.toHaveBeenCalled();
  });

  it("start tour acknowledges, starts the tour for the org, then closes", async () => {
    const { onboarding, coachmark, ref } = setup();
    fireEvent.click(screen.getByRole("button", { name: "startTour" }));
    await waitFor(() => expect(ref.close).toHaveBeenCalled());
    expect(onboarding.setPostImportDialogAcknowledged).toHaveBeenCalled();
    expect(coachmark.startTour).toHaveBeenCalledWith(organizationId);
  });
});

describe("showPostImportModalDialog", () => {
  const logger = { info: jest.fn() } as unknown as LogService;

  it("skips when already acknowledged", async () => {
    const open = jest.fn();
    const onboarding = { isPostImportDialogAcknowledged: jest.fn().mockResolvedValue(true) };
    expect(
      await showPostImportModalDialog(
        { open } as never,
        onboarding as never,
        {} as never,
        logger,
        organizationId,
      ),
    ).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens 600px wide, not closable, with the org id", async () => {
    const open = jest.fn().mockReturnValue("ref");
    const onboarding = { isPostImportDialogAcknowledged: jest.fn().mockResolvedValue(false) };
    const coachmark = { startTour: jest.fn() };
    await showPostImportModalDialog(
      { open } as never,
      onboarding as never,
      coachmark as never,
      logger,
      organizationId,
    );
    expect(open).toHaveBeenCalledWith(PostImportModalDialog, {
      data: { organizationId, onboardingService: onboarding, coachmarkService: coachmark },
      width: "600px",
      disableClose: true,
    });
  });
});
