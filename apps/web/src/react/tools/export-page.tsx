import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import { combineLatest, map, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { UserVerificationDialogComponent } from "@bitwarden/auth/angular";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Policy } from "@bitwarden/common/admin-console/models/domain/policy";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { isId, OrganizationId } from "@bitwarden/common/types/guid";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Container,
  FormControlGroup,
  FormField,
  IconButton,
  Input,
  PasswordInputToggle,
  RadioButton,
  Select,
  SelectOption,
  ToastService,
  useControlState,
  useCopyClick,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";
import { CredentialGeneratorService, Type } from "@bitwarden/generator-core";
import {
  ExportFormat,
  ExportFormatMetadata,
  VaultExportServiceAbstraction,
} from "@bitwarden/vault-export-core";

import { generateOnce } from "./generate-once";
import { PasswordStrength } from "./password-strength";
import { WebHeader } from "../web-header";

const EncryptedExportType = { AccountEncrypted: 0, FileEncrypted: 1 } as const;
const EMPTY_CONTEXT = {
  organizations: [] as Organization[],
  disablePersonal: false,
  ownership: false,
  allPolicies: [] as Policy[],
};

export function ExportPage() {
  return <VaultExportPage />;
}

export function OrganizationExportPage() {
  const { organizationId } = useParams();
  if (!isId<OrganizationId>(organizationId)) {
    throw new Error("Invalid OrganizationId provided in route parameter `organizationId`");
  }
  return <VaultExportPage fixedOrganizationId={organizationId} />;
}

function VaultExportPage({ fixedOrganizationId }: { fixedOrganizationId?: OrganizationId }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const config = useService(ConfigService);
  const accountService = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const collectionService = useService(CollectionService);
  const policies = useService(PolicyService);
  const exportService = useService(VaultExportServiceAbstraction);
  const events = useService(EventCollectionService);
  const generator = useService(CredentialGeneratorService);
  const downloads = useService(FileDownloadService);
  const dialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const showBreadcrumbs$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.VFO1Foundation),
    [config],
  );
  const showBreadcrumbs = useObservable(showBreadcrumbs$, false);
  const account = useObservable(accountService.activeAccount$, null);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState<OrganizationId | undefined>(
    fixedOrganizationId,
  );
  const [format, setFormat] = useState<ExportFormat>("json");
  const [encryptionType, setEncryptionType] = useState<number>(
    EncryptedExportType.AccountEncrypted,
  );
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // `bitSubmit`-style touch counter: each submit marks the file password fields touched.
  const [touchAll, setTouchAll] = useState(0);
  const [loading, setLoading] = useState(false);
  const [skippedAttachments, setSkippedAttachments] = useState(0);
  const context$ = useMemo(() => {
    if (!account) return of(EMPTY_CONTEXT);
    return combineLatest({
      collections: collectionService.decryptedCollections$(account.id),
      organizations: organizationService.memberOrganizations$(account.id),
      disablePersonal: policies.policyAppliesToUser$(
        PolicyType.DisablePersonalVaultExport,
        account.id,
      ),
      ownership: policies.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, account.id),
      allPolicies: policies.policies$(account.id),
    }).pipe(
      map(({ collections, organizations, disablePersonal, ownership, allPolicies }) => {
        const manageable = new Set(
          collections
            .filter((collection) => collection.manage)
            .map((collection) => collection.organizationId),
        );
        const available = fixedOrganizationId
          ? organizations.filter((organization) => organization.id === fixedOrganizationId)
          : organizations.filter((organization) => manageable.has(organization.id));
        return {
          organizations: available.sort((a, b) => a.name.localeCompare(b.name)),
          disablePersonal,
          ownership,
          allPolicies,
        };
      }),
    );
  }, [account, collectionService, fixedOrganizationId, organizationService, policies]);
  const context = useObservable(context$, EMPTY_CONTEXT);
  const organizations = context.organizations;
  const organizationId =
    fixedOrganizationId ??
    selectedOrganizationId ??
    (context.ownership ? organizations[0]?.id : undefined);
  const formats$ = useMemo(
    () => exportService.formats$({ isMyVault: !organizationId }),
    [exportService, organizationId],
  );
  const formatOptions = useObservable<ExportFormatMetadata[]>(formats$, []);
  const selectedFormat = formatOptions.some((candidate) => candidate.format === format)
    ? format
    : "json";
  const disabledByPolicy = context.disablePersonal && !fixedOrganizationId;
  const dataOwnership = context.ownership && !fixedOrganizationId;
  const ownershipForSelectedOrg = organizationId
    ? context.allPolicies.some(
        (policy) =>
          policy.type === PolicyType.OrganizationDataOwnership &&
          policy.organizationId === organizationId &&
          policy.enabled,
      )
    : false;

  const fileEncrypted =
    selectedFormat === "encrypted_json" && encryptionType === EncryptedExportType.FileEncrypted;
  const accountEncrypted =
    selectedFormat === "encrypted_json" && encryptionType === EncryptedExportType.AccountEncrypted;
  const selectedOrganization = organizations.find(
    (organization) => organization.id === organizationId,
  );
  const formDisabled = disabledByPolicy || (dataOwnership && organizations.length === 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!account || formDisabled) return;
    if (fileEncrypted && password !== confirmPassword) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("filePasswordConfirmationMismatch"),
      });
      return;
    }
    setTouchAll((count) => count + 1);
    if (fileEncrypted && (!password || !confirmPassword)) return;
    const verification = await UserVerificationDialogComponent.open(dialogs, {
      title: "confirmVaultExport",
      bodyText: fileEncrypted
        ? "fileEncryptedExportWarningDesc"
        : accountEncrypted
          ? "encExportKeyWarningDesc"
          : "exportUnencryptedWarningDesc",
      confirmButtonOptions: { text: "continue", type: "primary" },
    });
    if (verification.userAction === "cancel" || !verification.verificationSuccess) return;
    setLoading(true);
    try {
      const result = organizationId
        ? await exportService.getOrganizationExport(
            account.id,
            organizationId,
            selectedFormat,
            password,
            !fixedOrganizationId,
          )
        : await exportService.getExport(account.id, selectedFormat, password);
      downloads.download({
        fileName: result.fileName,
        blobData: result.data,
        blobOptions: { type: result.type },
      });
      setSkippedAttachments(
        result.type === "application/zip" ? (result.skippedAttachmentCount ?? 0) : 0,
      );
      toast.showToast({ variant: "success", message: t("exportSuccess") });
      await events.collect(
        organizationId
          ? EventType.Organization_ClientExportedVault
          : EventType.User_ClientExportedVault,
        null,
        false,
        organizationId,
      );
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      log.error(error);
      toast.showToast({ variant: "error", title: t("errorOccurred"), message: t("exportError") });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <WebHeader
        title={t("exportNoun")}
        breadcrumbs={
          showBreadcrumbs ? (
            <Breadcrumbs>
              <Breadcrumb
                icon="bwi-cog"
                onClick={() =>
                  void navigate(
                    fixedOrganizationId
                      ? `/organizations/${fixedOrganizationId}/settings`
                      : "/settings",
                  )
                }
              >
                {t("settings")}
              </Breadcrumb>
              <Breadcrumb active>{t("exportNoun")}</Breadcrumb>
            </Breadcrumbs>
          ) : undefined
        }
      />
      <Container>
        {disabledByPolicy && (
          <Callout type="danger" title={t("vaultExportDisabled")}>
            {t("personalVaultExportPolicyInEffect")}
          </Callout>
        )}
        <form id="react-export-form" noValidate onSubmit={submit}>
          {organizations.length > 0 && (
            <FormField label={t("exportFrom")} disableMargin required>
              <Select
                value={organizationId ?? "myVault"}
                // The Admin Console route fixes the organization, as Angular disables `vaultSelector`.
                disabled={formDisabled || !!fixedOrganizationId}
                onChange={(value) =>
                  setSelectedOrganizationId(
                    value === "myVault" || value == null ? undefined : (value as OrganizationId),
                  )
                }
              >
                {!dataOwnership && (
                  <SelectOption value="myVault" label={t("myVault")} icon="bwi-user" />
                )}
                {organizations.map((organization) => (
                  <SelectOption
                    key={organization.id}
                    value={organization.id}
                    label={organization.name}
                    icon="bwi-business"
                  />
                ))}
              </Select>
            </FormField>
          )}
          <p className="tw-text-muted tw-text-sm">
            {organizationId
              ? t(
                  ownershipForSelectedOrg
                    ? "exportingOrganizationVaultFromPasswordManagerWithDataOwnershipDesc"
                    : "exportingOrganizationVaultScopeDescription",
                  selectedOrganization?.name ?? "",
                )
              : t("exportingIndividualVaultScopeDescription")}
          </p>
          {/* A native `select[bitInput]`, as in Angular; "Export from" is the `bit-select`. */}
          <FormField label={t("fileFormat")} required>
            <Input
              as="select"
              value={selectedFormat}
              disabled={formDisabled}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setFormat(event.currentTarget.value as ExportFormat);
                setPassword("");
                setConfirmPassword("");
              }}
            >
              {formatOptions.map((option) => (
                <option key={option.format} value={option.format}>
                  {option.name}
                </option>
              ))}
            </Input>
          </FormField>
          {selectedFormat === "encrypted_json" && (
            <FormControlGroup
              as="bit-radio-group"
              aria-label="exportTypeHeading"
              label={t("exportTypeHeading")}
              name="fileEncryptionType"
              value={encryptionType}
              onChange={(value) => {
                setEncryptionType(value as number);
                setPassword("");
                setConfirmPassword("");
              }}
            >
              <RadioButton
                id="AccountEncrypted"
                className="tw-block"
                value={EncryptedExportType.AccountEncrypted}
                label={t("accountRestricted")}
                hint={t("accountRestrictedOptionDescription")}
              />
              <RadioButton
                id="FileEncrypted"
                className="tw-block"
                value={EncryptedExportType.FileEncrypted}
                label={t("passwordProtected")}
                hint={t("passwordProtectedOptionDescription")}
              />
            </FormControlGroup>
          )}
          {fileEncrypted && (
            // Keyed so a format or type change resets the controls, as `adjustValidators()` does.
            <FilePasswordFields
              key={`${selectedFormat}:${encryptionType}`}
              password={password}
              confirmPassword={confirmPassword}
              setPassword={setPassword}
              setConfirmPassword={setConfirmPassword}
              touchAllVersion={touchAll}
              onGenerate={async () => {
                if (!account) return;
                const generated = await generateOnce(
                  generator,
                  { source: "export", type: Type.password },
                  of(account),
                );
                setPassword(generated.credential);
                setConfirmPassword(generated.credential);
              }}
            />
          )}
          <Button type="submit" buttonType="primary" disabled={formDisabled} loading={loading}>
            {t("exportVerb")}
          </Button>
        </form>
        {skippedAttachments > 0 && (
          <Callout type="warning">
            {skippedAttachments === 1
              ? t("exportSuccessSkippedAttachment")
              : t("exportSuccessSkippedAttachments", skippedAttachments)}
          </Callout>
        )}
      </Container>
    </>
  );
}

/** The file password fields: `filePassword` and `confirmFilePassword`, both `Validators.required`. */
function FilePasswordFields({
  password,
  confirmPassword,
  setPassword,
  setConfirmPassword,
  touchAllVersion,
  onGenerate,
}: {
  password: string;
  confirmPassword: string;
  setPassword: (value: string) => void;
  setConfirmPassword: (value: string) => void;
  touchAllVersion: number;
  onGenerate: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [showFilePassword, setShowFilePassword] = useState(false);
  const copyFilePassword = useCopyClick({
    value: password,
    valueLabel: t("password"),
    showToast: true,
  });
  const passwordState = useControlState({
    value: password,
    validators: [Validators.required],
    touchAllVersion,
  });
  const confirmState = useControlState({
    value: confirmPassword,
    validators: [Validators.required],
    touchAllVersion,
  });
  return (
    <>
      <div className="tw-mb-3">
        <FormField
          label={t("filePassword")}
          controlId="filePassword"
          control={passwordState.state}
          hint={t("exportPasswordDescription")}
          // An array, not a fragment: FormField marks each child `bitSuffix`.
          suffix={[
            <PasswordInputToggle
              key="toggle"
              toggled={showFilePassword}
              onToggledChange={setShowFilePassword}
            />,
            <IconButton
              key="generate"
              type="button"
              icon="bwi-generate"
              label={t("generatePassword")}
              onClick={() => void onGenerate()}
            />,
            <IconButton
              key="copy"
              type="button"
              icon="bwi-clone"
              label={t("password")}
              disabled={!password}
              onClick={copyFilePassword}
            />,
          ]}
        >
          <Input
            name="password"
            type={showFilePassword ? "text" : "password"}
            value={password}
            onBlur={passwordState.markAsTouched}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setPassword(event.currentTarget.value)
            }
          />
        </FormField>
        <PasswordStrength password={password} showText />
      </div>
      <FormField
        label={t("confirmFilePassword")}
        controlId="confirmFilePassword"
        control={confirmState.state}
        suffix={
          <PasswordInputToggle toggled={showFilePassword} onToggledChange={setShowFilePassword} />
        }
      >
        <Input
          name="confirmFilePassword"
          type={showFilePassword ? "text" : "password"}
          value={confirmPassword}
          onBlur={confirmState.markAsTouched}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setConfirmPassword(event.currentTarget.value)
          }
        />
      </FormField>
    </>
  );
}
