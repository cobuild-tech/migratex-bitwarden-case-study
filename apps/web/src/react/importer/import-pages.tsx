import { ReactNode, useMemo, useState } from "react";
import { firstValueFrom, map } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import {
  canAccessVaultTab,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { ThemeTypes } from "@bitwarden/common/platform/enums";
import { isId, OrganizationId } from "@bitwarden/common/types/guid";
import {
  FilePasswordPromptDialog,
  ImportControls,
  ImportErrorDialog,
  ImportSkippedItemsDialog,
  ImportSkippedItemsDialogData,
  ImportShellProgress,
  ImportSourceSelect,
  ImportSuccessDialog,
  ImportSuccessDialogData,
  LegacyImport,
  isImportPickerVendor,
} from "@bitwarden/importer-react";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  Container,
  DialogService,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import { WebHeader } from "../web-header";

function useDarkTheme() {
  const themes = useService(AbstractThemingService);
  const dark$ = useMemo(
    () => themes.theme$.pipe(map((theme) => theme === ThemeTypes.Dark)),
    [themes],
  );
  return useObservable(dark$, false);
}

function UpgradedFrame({ step, children }: { step: 1 | 2; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <WebHeader title={t("importNoun")} />
      <div className="tw-max-w-6xl">
        <ImportShellProgress step={step} />
        {children}
      </div>
    </>
  );
}

export function useImportDialogs() {
  const dialogs = useService(DialogService);
  return {
    requestPassword: async () => {
      const dialog = dialogs.open<string>(FilePasswordPromptDialog, { ariaModal: true });
      return (await firstValueFrom(dialog.closed)) ?? null;
    },
    // Angular hands the caught value to the dialog unchanged (`data: e`).
    showError: (error: unknown) => {
      dialogs.open<unknown, Error>(ImportErrorDialog, { data: error as Error });
    },
    showCompletion: (
      completion: Parameters<Parameters<typeof ImportControls>[0]["onComplete"]>[0],
      destination?: { returnUrl: string; returnLabel: string },
    ) => {
      if (completion.kind === "imported" && completion.result.errors.length > 0) {
        dialogs.open<boolean, ImportSkippedItemsDialogData>(ImportSkippedItemsDialog, {
          data: { errors: completion.result.errors, ...destination },
        });
      } else {
        dialogs.open<unknown, ImportSuccessDialogData>(ImportSuccessDialog, {
          data:
            completion.kind === "imported"
              ? { importResult: completion.result, ...destination }
              : { sdkSummary: completion.summary, ...destination },
        });
      }
    },
  };
}

export function ImportSourcePage() {
  const navigate = useNavigate();
  const query = useQueryParams();
  const isDark = useDarkTheme();
  const initialSource = isImportPickerVendor(query.source) ? query.source : undefined;
  return (
    <UpgradedFrame step={1}>
      <ImportSourceSelect
        initialSource={initialSource}
        isDark={isDark}
        onContinue={(source) => void navigate(["/tools/import", source])}
      />
    </UpgradedFrame>
  );
}

export function ImportControlsPage() {
  const params = useParams();
  const navigate = useNavigate();
  const dialog = useImportDialogs();
  if (!isImportPickerVendor(params.importType)) {
    void navigate("/tools/import", { replaceUrl: true });
    return null;
  }
  return (
    <UpgradedFrame step={2}>
      <ImportControls
        importType={params.importType}
        onBack={() =>
          void navigate("/tools/import", { queryParams: { source: params.importType } })
        }
        onComplete={async (completion) => {
          dialog.showCompletion(completion);
          // Angular's host navigates without waiting, so Continue's busy state ends at once.
          void navigate("/vault");
        }}
        onError={dialog.showError}
        requestPassword={dialog.requestPassword}
      />
    </UpgradedFrame>
  );
}

/** The host-level submit button of `import-web`/`org-import` (outside `tools-import`). */
function useHostSubmit() {
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);
  return { loading, disabled, onLoadingChange: setLoading, onDisabledChange: setDisabled };
}

function HostSubmitButton({ loading, disabled }: { loading: boolean; disabled: boolean }) {
  const { t } = useI18n();
  return (
    <Button
      form="import_form_importForm"
      type="submit"
      buttonType="primary"
      disabled={disabled}
      loading={loading}
    >
      {t("importVerb")}
    </Button>
  );
}

export function LegacyImportPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const dialog = useImportDialogs();
  const host = useHostSubmit();
  return (
    <>
      <WebHeader title={t("importNoun")} />
      <Container>
        <LegacyImport
          embedded
          onLoadingChange={host.onLoadingChange}
          onDisabledChange={host.onDisabledChange}
          requestPassword={dialog.requestPassword}
          onError={dialog.showError}
          onResult={(completion) => dialog.showCompletion(completion)}
          onComplete={async () => {
            await navigate("/vault");
          }}
        />
        <HostSubmitButton loading={host.loading} disabled={host.disabled} />
      </Container>
    </>
  );
}

export function OrganizationImportSourcePage() {
  const { t } = useI18n();
  const params = useParams();
  if (!isId<OrganizationId>(params.organizationId)) {
    throw new Error("Invalid OrganizationId provided in route parameter `organizationId`");
  }
  return (
    <>
      <WebHeader title={t("importNoun")} />
      <div className="tw-max-w-6xl">
        <ImportSourceSelect onContinue={() => undefined} isDark={useDarkTheme()} />
      </div>
    </>
  );
}

export function LegacyOrganizationImportPage() {
  const { t } = useI18n();
  const params = useParams();
  const query = useQueryParams();
  const navigate = useNavigate();
  const dialog = useImportDialogs();
  const host = useHostSubmit();
  const config = useService(ConfigService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const showBreadcrumbs$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.VFO1Foundation),
    [config],
  );
  const showBreadcrumbs = useObservable(showBreadcrumbs$, false);
  if (!isId<OrganizationId>(params.organizationId)) {
    throw new Error("Invalid OrganizationId provided in route parameter `organizationId`");
  }
  const organizationId = params.organizationId;
  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb
        icon="bwi-cog"
        onClick={() => void navigate(["/organizations", organizationId, "settings"])}
      >
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("importNoun")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;
  return (
    <>
      <WebHeader title={t("importNoun")} breadcrumbs={breadcrumbs} />
      <Container>
        <LegacyImport
          embedded
          onLoadingChange={host.onLoadingChange}
          onDisabledChange={host.onDisabledChange}
          fixedOrganizationId={organizationId}
          requestPassword={dialog.requestPassword}
          onError={dialog.showError}
          onResult={(completion) =>
            dialog.showCompletion(
              completion,
              query.returnTo === "access-intelligence"
                ? {
                    returnUrl: `/organizations/${organizationId}/access-intelligence?source=import&status=success`,
                    returnLabel: t("goToAccessIntelligence"),
                  }
                : undefined,
            )
          }
          onComplete={async () => {
            const account = await firstValueFrom(accounts.activeAccount$);
            if (account == null) return;
            const organization = await firstValueFrom(
              organizations
                .organizations$(account.id)
                .pipe(map((values) => values.find((item) => item.id === organizationId))),
            );
            if (organization && canAccessVaultTab(organization)) {
              await navigate(["/organizations", organizationId, "vault"]);
            }
          }}
        />
        <HostSubmitButton loading={host.loading} disabled={host.disabled} />
      </Container>
    </>
  );
}

export { ImportShellProgress };
