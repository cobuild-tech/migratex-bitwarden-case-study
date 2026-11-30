import { signal } from "@angular/core";
import { BehaviorSubject, of } from "rxjs";

import { AutomaticUserConfirmationService } from "@bitwarden/auto-confirm";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Policy } from "@bitwarden/common/admin-console/models/domain/policy";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { ServerSettings } from "@bitwarden/common/platform/models/domain/server-settings";
import { UserId } from "@bitwarden/common/types/guid";
import { SideNavService } from "@bitwarden/components";
import { LogService } from "@bitwarden/logging";
import { DialogService } from "@bitwarden/react-components";
import {
  CoachmarkService,
  NewExperienceDialogResult,
  NewExperienceDialogService,
  VaultItemsTransferService,
} from "@bitwarden/vault";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { autoConfirmPolicyEditor } from "../../../react/admin-console/policies/editors/auto-confirm";
import { PolicyEditDrawer } from "../../../react/admin-console/policies/policy-edit-drawer";
import { autoConfirmPolicyDefinition } from "../../../react/admin-console/policies/policy-register";
import { UnifiedUpgradePromptService } from "../../billing/individual/upgrade/services";

import { WebVaultExtensionPromptService } from "./web-vault-extension-prompt.service";
import { WebVaultPromptService } from "./web-vault-prompt.service";
import { WelcomeDialogService } from "./welcome-dialog.service";

describe("WebVaultPromptService", () => {
  let testInjector: TestInjector;

  afterEach(() => {
    testInjector?.destroy();
  });
  let service: WebVaultPromptService;

  const mockUserId = "user-123" as UserId;
  const mockOrganizationId = "org-456";

  const open = jest.fn();
  /** Calls that opened the auto-confirm policy drawer. */
  const drawerOpens = () => open.mock.calls.filter(([component]) => component === PolicyEditDrawer);
  const policies$ = jest.fn().mockReturnValue(of([]));
  const configurationAutoConfirm$ = jest
    .fn()
    .mockReturnValue(
      of({ showSetupDialog: false, enabled: false, showBrowserNotification: false }),
    );
  const upsertAutoConfirm = jest.fn().mockResolvedValue(undefined);
  const organizations$ = jest.fn().mockReturnValue(of([]));
  const displayUpgradePromptConditionally = jest.fn().mockResolvedValue(false);
  const enforceOrganizationDataOwnership = jest.fn().mockResolvedValue(undefined);
  const conditionallyShowWelcomeDialog = jest.fn().mockResolvedValue(false);
  const logError = jest.fn();
  const conditionallyPromptUserForExtension = jest.fn().mockResolvedValue(false);
  const conditionallyOpenNewExperience = jest.fn().mockResolvedValue(null);
  const sideNavOpen = signal(false);
  const tourRunning = signal(false);

  let serverSettings$: BehaviorSubject<ServerSettings | null>;
  let activeAccount$: BehaviorSubject<Account | null>;

  function createAccount(overrides: Partial<Account> = {}): Account {
    return {
      id: mockUserId,
      creationDate: new Date(),
      ...overrides,
    } as Account;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    tourRunning.set(false);

    activeAccount$ = new BehaviorSubject<Account | null>(createAccount());
    serverSettings$ = new BehaviorSubject<ServerSettings | null>(new ServerSettings());

    testInjector = new TestInjector([
      WebVaultPromptService,
      { provide: UnifiedUpgradePromptService, useValue: { displayUpgradePromptConditionally } },
      { provide: VaultItemsTransferService, useValue: { enforceOrganizationDataOwnership } },
      { provide: PolicyService, useValue: { policies$ } },
      { provide: AccountService, useValue: { activeAccount$ } },
      { provide: ConfigService, useValue: { serverSettings$: serverSettings$.asObservable() } },
      {
        provide: AutomaticUserConfirmationService,
        useValue: { configuration$: configurationAutoConfirm$, upsert: upsertAutoConfirm },
      },
      { provide: OrganizationService, useValue: { organizations$ } },
      { provide: DialogService, useValue: { open } },
      { provide: LogService, useValue: { error: logError } },
      {
        provide: WebVaultExtensionPromptService,
        useValue: { conditionallyPromptUserForExtension },
      },
      {
        provide: WelcomeDialogService,
        useValue: { conditionallyShowWelcomeDialog, conditionallyPromptUserForExtension },
      },
      {
        provide: NewExperienceDialogService,
        useValue: { conditionallyOpen: conditionallyOpenNewExperience },
      },
      { provide: SideNavService, useValue: { open: sideNavOpen } },
      { provide: CoachmarkService, useValue: { isRunning: tourRunning.asReadonly() } },
    ]);

    service = testInjector.get(WebVaultPromptService);
  });

  describe("conditionallyPromptUser", () => {
    it("calls displayUpgradePromptConditionally", async () => {
      await service.conditionallyPromptUser();

      expect(
        service["unifiedUpgradePromptService"].displayUpgradePromptConditionally,
      ).toHaveBeenCalled();
    });

    it("calls enforceOrganizationDataOwnership with the userId", async () => {
      await service.conditionallyPromptUser();

      expect(
        service["vaultItemTransferService"].enforceOrganizationDataOwnership,
      ).toHaveBeenCalledWith(mockUserId);
    });

    it("calls conditionallyPromptUserForExtension with the userId", async () => {
      await service.conditionallyPromptUser();

      expect(
        service["webVaultExtensionPromptService"].conditionallyPromptUserForExtension,
      ).toHaveBeenCalledWith(mockUserId);
    });

    it("skips onboarding prompts but not policy flows when suppressOnboardingInterstitials is enabled", async () => {
      serverSettings$.next(new ServerSettings({ suppressOnboardingInterstitials: true }));

      await service.conditionallyPromptUser();

      expect(enforceOrganizationDataOwnership).toHaveBeenCalledWith(mockUserId);
      expect(displayUpgradePromptConditionally).not.toHaveBeenCalled();
      expect(conditionallyShowWelcomeDialog).not.toHaveBeenCalled();
      expect(conditionallyOpenNewExperience).not.toHaveBeenCalled();
      expect(conditionallyPromptUserForExtension).not.toHaveBeenCalled();
    });

    it("skips onboarding prompts but not policy flows while a tour is running", async () => {
      tourRunning.set(true);

      await service.conditionallyPromptUser();

      expect(enforceOrganizationDataOwnership).toHaveBeenCalledWith(mockUserId);
      expect(displayUpgradePromptConditionally).not.toHaveBeenCalled();
      expect(conditionallyShowWelcomeDialog).not.toHaveBeenCalled();
      expect(conditionallyOpenNewExperience).not.toHaveBeenCalled();
      expect(conditionallyPromptUserForExtension).not.toHaveBeenCalled();
    });
  });

  describe("new experience dialog", () => {
    it("offers it the redesigned vault screenshots", async () => {
      await service.conditionallyPromptUser();

      expect(conditionallyOpenNewExperience).toHaveBeenCalledWith(mockUserId, {
        lightImgSrc: "images/new-experience/new-experience.light.png",
        darkImgSrc: "images/new-experience/new-experience.dark.png",
      });
    });

    it("skips it for a user who was just welcomed to Bitwarden", async () => {
      conditionallyShowWelcomeDialog.mockResolvedValueOnce(true);

      await service.conditionallyPromptUser();

      expect(conditionallyOpenNewExperience).not.toHaveBeenCalled();
    });

    it("opens the side nav once it has opened, so the tour callout is visible", async () => {
      sideNavOpen.set(false);
      conditionallyOpenNewExperience.mockResolvedValueOnce(NewExperienceDialogResult.Explore);

      await service.conditionallyPromptUser();

      expect(sideNavOpen()).toBe(true);
    });

    it("leaves the side nav alone when it did not open", async () => {
      sideNavOpen.set(false);

      await service.conditionallyPromptUser();

      expect(sideNavOpen()).toBe(false);
    });

    it("leaves the upgrade prompt for the next load when it opened", async () => {
      conditionallyOpenNewExperience.mockResolvedValueOnce(true);

      await service.conditionallyPromptUser();

      expect(displayUpgradePromptConditionally).not.toHaveBeenCalled();
    });

    it("holds back the extension prompt when it opened, so the two do not stack", async () => {
      conditionallyOpenNewExperience.mockResolvedValueOnce(NewExperienceDialogResult.Explore);

      await service.conditionallyPromptUser();

      expect(conditionallyPromptUserForExtension).not.toHaveBeenCalled();
    });

    it("lets the extension prompt through when it did not open", async () => {
      await service.conditionallyPromptUser();

      expect(conditionallyPromptUserForExtension).toHaveBeenCalledWith(mockUserId);
    });
  });

  describe("setupAutoConfirm", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("waits for the walkthrough to end when the new experience dialog started it", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: true, enabled: false, showBrowserNotification: false }),
      );
      policies$.mockReturnValueOnce(of([]));
      organizations$.mockReturnValueOnce(
        of([{ id: mockOrganizationId, canEnableAutoConfirmPolicy: true } as Organization]),
      );
      conditionallyOpenNewExperience.mockImplementationOnce(async () => {
        tourRunning.set(true);
        return true;
      });
      open.mockReturnValue({ closed: of(undefined) });

      void service.conditionallyPromptUser();
      await jest.advanceTimersByTimeAsync(0);
      testInjector.flushEffects();
      await jest.advanceTimersByTimeAsync(0);
      expect(drawerOpens()).toHaveLength(0);

      tourRunning.set(false);
      testInjector.flushEffects();
      await jest.advanceTimersByTimeAsync(0);
      expect(drawerOpens()).toHaveLength(1);
    });

    it("shows dialog when all conditions are met", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: true, enabled: false, showBrowserNotification: false }),
      );
      policies$.mockReturnValueOnce(of([]));

      const mockOrg = {
        id: mockOrganizationId,
        canManagePolicies: true,
        canEnableAutoConfirmPolicy: true,
      } as Organization;
      organizations$.mockReturnValueOnce(of([mockOrg]));

      open.mockReturnValue({ closed: of(undefined) });

      void service.conditionallyPromptUser();

      await jest.advanceTimersByTimeAsync(0);

      expect(drawerOpens()).toEqual([
        [
          PolicyEditDrawer,
          {
            data: {
              policy: { ...autoConfirmPolicyDefinition, firstTimeDialog: true },
              organization: expect.objectContaining({ id: mockOrganizationId }),
              editor: autoConfirmPolicyEditor,
              modal: true,
            },
          },
        ],
      ]);
    });

    it("does not show dialog when policy is already enabled", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: true, enabled: false, showBrowserNotification: false }),
      );

      const mockPolicy = {
        type: PolicyType.AutomaticUserConfirmation,
        enabled: true,
      } as Policy;
      policies$.mockReturnValueOnce(of([mockPolicy]));

      const mockOrg = {
        id: mockOrganizationId,
      } as Organization;
      organizations$.mockReturnValueOnce(of([mockOrg]));

      void service.conditionallyPromptUser();

      await jest.advanceTimersByTimeAsync(0);

      expect(drawerOpens()).toHaveLength(0);
    });

    it("does not show dialog when showSetupDialog is false", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: false, enabled: false, showBrowserNotification: false }),
      );
      policies$.mockReturnValueOnce(of([]));

      const mockOrg = {
        id: mockOrganizationId,
      } as Organization;
      organizations$.mockReturnValueOnce(of([mockOrg]));

      void service.conditionallyPromptUser();

      await jest.advanceTimersByTimeAsync(0);

      expect(drawerOpens()).toHaveLength(0);
    });

    it("does not show dialog when organization is undefined", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: true, enabled: false, showBrowserNotification: false }),
      );
      policies$.mockReturnValueOnce(of([]));
      organizations$.mockReturnValueOnce(of([]));

      void service.conditionallyPromptUser();

      await jest.advanceTimersByTimeAsync(0);

      expect(drawerOpens()).toHaveLength(0);
    });

    it("does not show dialog when organization cannot enable auto-confirm policy", async () => {
      configurationAutoConfirm$.mockReturnValueOnce(
        of({ showSetupDialog: true, enabled: false, showBrowserNotification: false }),
      );
      policies$.mockReturnValueOnce(of([]));

      const mockOrg = {
        id: mockOrganizationId,
        canManagePolicies: false,
      } as Organization;

      organizations$.mockReturnValueOnce(of([mockOrg]));

      void service.conditionallyPromptUser();

      await jest.advanceTimersByTimeAsync(0);

      expect(drawerOpens()).toHaveLength(0);
    });
  });
});
