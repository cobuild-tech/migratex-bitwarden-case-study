import { useEffect, useMemo, useRef, useState } from "react";
import { combineLatest, firstValueFrom, from, lastValueFrom, map, switchMap } from "rxjs";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationApiKeyRequest } from "@bitwarden/common/admin-console/models/request/organization-api-key.request";
import { OrganizationCollectionManagementUpdateRequest } from "@bitwarden/common/admin-console/models/request/organization-collection-management-update.request";
import { OrganizationKeysRequest } from "@bitwarden/common/admin-console/models/request/organization-keys.request";
import { OrganizationUpdateRequest } from "@bitwarden/common/admin-console/models/request/organization-update.request";
import { OrganizationResponse } from "@bitwarden/common/admin-console/models/response/organization.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { SecretVerificationRequest } from "@bitwarden/common/auth/models/request/secret-verification.request";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType, toCipherTypeName } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Avatar,
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Checkbox,
  Container,
  Dialog,
  DialogService,
  FormControl,
  FormField,
  Icon,
  Input,
  Link,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";

import { PurgeVaultComponent } from "../../../app/vault/settings/purge-vault.component";
import { UserVerificationFormInput } from "../../auth/user-verification-form-input";
import { ApiKeyDialog } from "../../key-management/security-keys";
import { AccountFingerprint, DangerZone } from "../../settings/account";
import { WebHeader } from "../../web-header";

export type DeleteOrganizationRequestType = "InvalidFamiliesForEnterprise" | "RegularDelete";
export const DeleteOrganizationDialogResult = {
  Deleted: "deleted",
  Canceled: "canceled",
} as const;
export type DeleteOrganizationDialogResult =
  (typeof DeleteOrganizationDialogResult)[keyof typeof DeleteOrganizationDialogResult];

export type DeleteOrganizationDialogData = {
  organizationId: string;
  requestType: DeleteOrganizationRequestType;
};

export type OrganizationContentSummary = {
  totalItemCount: number;
  itemCountByType: { count: number; localizationKey: string }[];
};

/** The content warning shown before deleting an organization. */
export function buildOrganizationContentSummary(ciphers: CipherView[]): OrganizationContentSummary {
  const activeItems = ciphers.filter((item) => item.deletedDate == null);
  const itemCountByType: OrganizationContentSummary["itemCountByType"] = [];
  for (const type of Utils.iterateEnum(CipherType)) {
    const count = activeItems.filter((item) => item.type === type).length;
    if (count === 0) continue;
    const typeName = toCipherTypeName(type);
    if (typeName != null) {
      itemCountByType.push({
        count,
        localizationKey: `type${typeName}${count === 1 ? "" : "Plural"}`,
      });
    }
  }
  return { totalItemCount: activeItems.length, itemCountByType };
}

/** React port of `DeleteOrganizationDialogComponent`. */
export function DeleteOrganizationDialog() {
  const { t } = useI18n();
  const data = useDialogData<DeleteOrganizationDialogData>();
  const ref = useDialogRef<DeleteOrganizationDialogResult>();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const ciphers = useService(CipherService);
  const api = useService(OrganizationApiServiceAbstraction);
  const userVerification = useService(UserVerificationService);
  const toast = useService(ToastService);
  const secret = useRef<Parameters<typeof userVerification.buildRequest>[0] | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [organization, setOrganization] = useState<Organization>();
  const [summary, setSummary] = useState<OrganizationContentSummary>({
    totalItemCount: 0,
    itemCountByType: [],
  });

  useEffect(() => {
    // One owned subscription combines the organization and its content before showing the dialog.
    // eslint-disable-next-line no-restricted-syntax
    const subscription = accounts.activeAccount$
      .pipe(
        getUserId,
        switchMap((userId) =>
          combineLatest([
            organizations.organizations$(userId).pipe(getOrganizationById(data.organizationId)),
            from(ciphers.getAllFromApiForOrganization(data.organizationId)),
          ]),
        ),
      )
      .subscribe(([org, items]) => {
        setOrganization(org);
        setSummary(buildOrganizationContentSummary(items));
      });
    return () => subscription.unsubscribe();
  }, [accounts, organizations, ciphers, data.organizationId]);

  const submit = async () => {
    if (organization == null || secret.current == null) return;
    const request = await userVerification.buildRequest(secret.current);
    await api.delete(organization.id, request);
    toast.showToast({
      variant: "success",
      title: t("organizationDeleted"),
      message: t("organizationDeletedDesc"),
    });
    await ref.close(DeleteOrganizationDialogResult.Deleted);
  };

  return (
    <Dialog
      title={t("deleteOrganization")}
      loading={organization == null}
      footer={
        <>
          <Button type="button" buttonType="danger" disabled={organization == null} action={submit}>
            {t("deleteOrganization")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => void ref.close(DeleteOrganizationDialogResult.Canceled)}
          >
            {t("cancel")}
          </Button>
        </>
      }
    >
      <Callout type="warning">
        {t("deletingOrganizationIsPermanentWarning", organization?.name)}
      </Callout>
      <div id="organizationDeleteDescription">
        {data.requestType === "InvalidFamiliesForEnterprise" ? (
          t("orgCreatedSponsorshipInvalid")
        ) : summary.totalItemCount > 0 ? (
          <>
            {t("deletingOrganizationContentWarning", organization?.name)}
            <ul>
              {summary.itemCountByType.map((item) => (
                <li key={item.localizationKey}>
                  {item.count} {t(item.localizationKey)}
                </li>
              ))}
            </ul>
            {t("deletingOrganizationActiveUserAccountsWarning")}
          </>
        ) : null}
      </div>
      <UserVerificationFormInput
        onChange={(value) => {
          secret.current = value;
        }}
        invalidSecret={invalidSecret}
        onInvalidSecretChange={setInvalidSecret}
        onPasteSubmit={() => void submit()}
      />
    </Dialog>
  );
}

type OrganizationForm = { orgName: string; billingEmail: string };
type CollectionManagementForm = {
  limitCollectionCreation: boolean;
  limitCollectionDeletion: boolean;
  limitItemDeletion: boolean;
  allowAdminAccessToAllCollectionItems: boolean;
};

const emptyCollectionManagement: CollectionManagementForm = {
  limitCollectionCreation: false,
  limitCollectionDeletion: false,
  limitItemDeletion: false,
  allowAdminAccessToAllCollectionItems: false,
};

/** React port of the organization settings `AccountComponent`. */
export function OrganizationAccountPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const navigate = useNavigate();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const api = useService(OrganizationApiServiceAbstraction);
  const platform = useService(PlatformUtilsService);
  const keys = useService(KeyService);
  const legacyKeys = useService(LegacyCompatKeyService);
  const config = useService(ConfigService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const [loading, setLoading] = useState(true);
  const [organization, setOrganization] = useState<Organization>();
  const [response, setResponse] = useState<OrganizationResponse>();
  const [publicKey, setPublicKey] = useState<Uint8Array>();
  const selfHosted = platform.isSelfHost();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const tv = (legacy: string, current: string) => t(vfo1 ? current : legacy);

  const form = useBitForm<OrganizationForm>({
    mode: "all",
    defaultValues: { orgName: "", billingEmail: "" },
  });
  const orgName = useBitField({
    control: form.control,
    name: "orgName",
    validators: [Validators.required, Validators.maxLength(50)],
  });
  const billingEmail = useBitField({
    control: form.control,
    name: "billingEmail",
    validators: [Validators.required, Validators.email, Validators.maxLength(256)],
  });
  const collectionForm = useBitForm<CollectionManagementForm>({
    mode: "all",
    defaultValues: emptyCollectionManagement,
  });
  const allowAdmin = useBitField({
    control: collectionForm.control,
    name: "allowAdminAccessToAllCollectionItems",
  });
  const limitCreation = useBitField({
    control: collectionForm.control,
    name: "limitCollectionCreation",
  });
  const limitDeletion = useBitField({
    control: collectionForm.control,
    name: "limitCollectionDeletion",
  });
  const limitItems = useBitField({ control: collectionForm.control, name: "limitItemDeletion" });

  useEffect(() => {
    if (!organizationId) return;
    // One owned subscription preserves Angular's request ordering and form re-patching behavior.
    // eslint-disable-next-line no-restricted-syntax
    const subscription = accounts.activeAccount$
      .pipe(
        getUserId,
        switchMap((userId) =>
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
        switchMap((org) =>
          combineLatest([from(api.get(org!.id)), from(api.getKeys(org!.id))]).pipe(
            map(([orgResponse, orgKeys]) => [org, orgResponse, orgKeys] as const),
          ),
        ),
      )
      .subscribe(([org, orgResponse, orgKeys]) => {
        setOrganization(org);
        setResponse(orgResponse);
        setPublicKey(Utils.fromB64ToArray(orgKeys?.publicKey));
        form.reset({ orgName: orgResponse.name, billingEmail: orgResponse.billingEmail });
        collectionForm.reset({
          limitCollectionCreation: orgResponse.limitCollectionCreation,
          limitCollectionDeletion: orgResponse.limitCollectionDeletion,
          limitItemDeletion: orgResponse.limitItemDeletion,
          allowAdminAccessToAllCollectionItems: orgResponse.allowAdminAccessToAllCollectionItems,
        });
        setLoading(false);
      });
    return () => subscription.unsubscribe();
    // Angular re-patches both forms whenever its organization stream emits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, organizations, api, organizationId]);

  const canEditName = !selfHosted;
  const canEditBillingEmail = !selfHosted && !!organization?.canEditSubscription;

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger()) || response == null || !organizationId) return;
    const values = form.getValues();
    const request: OrganizationUpdateRequest = {
      name: canEditName ? values.orgName : undefined,
      billingEmail: canEditBillingEmail ? values.billingEmail : undefined,
    };
    if (!response.hasPublicAndPrivateKeys) {
      const orgShareKey = await firstValueFrom(
        accounts.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => keys.orgKeys$(userId)),
        ),
      );
      const key = orgShareKey?.[organizationId as OrganizationId] ?? null;
      const pair = await legacyKeys.makeKeyPair(key!);
      request.keys = new OrganizationKeysRequest(pair[0], pair[1].encryptedString!);
    }
    await api.save(organizationId, request);
    toast.showToast({ variant: "success", message: t("organizationUpdated") });
  };

  const submitCollectionManagement = async () => {
    if (!organizationId) return;
    const values = collectionForm.getValues();
    await api.updateCollectionManagement(
      organizationId,
      new OrganizationCollectionManagementUpdateRequest(values),
    );
    toast.showToast({
      variant: "success",
      message: tv("updatedCollectionManagement", "updatedSharedFolderManagement"),
    });
  };

  const openApiKey = (rotation: boolean) => {
    if (!organizationId) return;
    dialogs.open(ApiKeyDialog, {
      data: {
        keyType: "organization",
        isRotation: rotation,
        entityId: organizationId,
        postKey: (id: string, request: SecretVerificationRequest) =>
          rotation
            ? api.rotateApiKey(id, request as OrganizationApiKeyRequest)
            : api.getOrCreateApiKey(id, request as OrganizationApiKeyRequest),
        scope: "api.organization",
        grantType: "client_credentials",
        apiKeyTitle: "apiKey",
        apiKeyWarning: "apiKeyWarning",
        apiKeyDescription: rotation ? "apiKeyRotateDesc" : "apiKeyDesc",
      },
    });
  };

  const deleteOrganization = async () => {
    if (!organizationId) return;
    const ref = dialogs.open(DeleteOrganizationDialog, {
      data: { organizationId, requestType: "RegularDelete" },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === DeleteOrganizationDialogResult.Deleted) await navigate("/");
  };
  const purgeVault = async () => {
    if (!organizationId) return;
    const ref = PurgeVaultComponent.open(angularDialogs, { data: { organizationId } });
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const breadcrumbs = vfo1 ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" href={`#/organizations/${organizationId}/settings`}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("organizationInfo")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t("organizationInfo")} breadcrumbs={breadcrumbs} />
      <Container>
        {loading && (
          <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
        )}
        {response && !loading && (
          <BitForm form={form} onSubmit={submit}>
            <div className="tw-grid tw-grid-cols-2 tw-gap-5">
              <div>
                <FormField label={t("organizationName")} control={orgName.control}>
                  <Input
                    {...orgName.field}
                    disabled={!canEditName}
                    value={orgName.field.value ?? ""}
                  />
                </FormField>
                <FormField label={t("billingEmail")} control={billingEmail.control}>
                  <Input
                    type="email"
                    {...billingEmail.field}
                    disabled={!canEditBillingEmail}
                    value={billingEmail.field.value ?? ""}
                  />
                </FormField>
              </div>
              <div>
                <Avatar text={response.name} id={response.id} size="2xl" />
                {publicKey && organizationId && (
                  <AccountFingerprint
                    fingerprintMaterial={organizationId}
                    publicKeyBuffer={publicKey}
                    fingerprintLabel={t("yourOrganizationsFingerprint")}
                  />
                )}
              </div>
            </div>
            <Button formButton type="submit" buttonType="primary">
              {t("save")}
            </Button>
          </BitForm>
        )}

        {organization?.useApi && (
          <section>
            <Typography as="h1" variant="h1" className="tw-mt-16 tw-pb-2.5">
              {t("apiKey")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("apiKeyDesc")}{" "}
              <Link href="https://docs.bitwarden.com" target="_blank" rel="noreferrer">
                {t("learnMoreAboutApi")}
              </Link>
            </Typography>
            <div className="tw-flex tw-gap-2">
              <Button type="button" onClick={() => openApiKey(false)}>
                {t("viewApiKey")}
              </Button>
              <Button type="button" onClick={() => openApiKey(true)}>
                {t("rotateApiKey")}
              </Button>
            </div>
          </section>
        )}

        {response && !loading && (
          <BitForm form={collectionForm} onSubmit={submitCollectionManagement}>
            <Typography as="h1" variant="h1" className="tw-mt-16 tw-pb-2.5">
              {tv("collectionManagement", "sharedFolderManagement")}
            </Typography>
            <Typography as="p" variant="body1">
              {tv("collectionManagementDescription", "sharedFolderManagementDescription")}{" "}
              <Link
                href="https://bitwarden.com/help/collection-management/"
                target="_blank"
                rel="noreferrer"
              >
                {tv("learnMoreAboutCollectionManagement", "learnMoreAboutSharedFolderManagement")}{" "}
                <Icon name="bwi-external-link" />
              </Link>
            </Typography>
            <FormControl
              label={tv(
                "allowAdminAccessToAllCollectionItemsDescription",
                "allowAdminAccessToAllSharedFoldersDescription",
              )}
            >
              <Checkbox
                checked={!!allowAdmin.field.value}
                onChange={(event) => allowAdmin.field.onChange(event.target.checked)}
                onBlur={allowAdmin.field.onBlur}
              />
            </FormControl>
            <FormControl
              label={tv(
                "restrictCollectionCreationDescription",
                "restrictSharedFolderCreationDescription",
              )}
            >
              <Checkbox
                checked={!!limitCreation.field.value}
                onChange={(event) => limitCreation.field.onChange(event.target.checked)}
                onBlur={limitCreation.field.onBlur}
              />
            </FormControl>
            <FormControl
              label={tv(
                "restrictCollectionDeletionDescription",
                "restrictSharedFolderDeletionDescription",
              )}
            >
              <Checkbox
                checked={!!limitDeletion.field.value}
                onChange={(event) => limitDeletion.field.onChange(event.target.checked)}
                onBlur={limitDeletion.field.onBlur}
              />
            </FormControl>
            <FormControl
              label={
                <>
                  {t("restrictItemDeletionDescriptionStart")}{" "}
                  <span className="tw-italic">{tv("manageCollection", "manage")}</span>{" "}
                  {t("restrictItemDeletionDescriptionEnd")}
                </>
              }
            >
              <Checkbox
                checked={!!limitItems.field.value}
                onChange={(event) => limitItems.field.onChange(event.target.checked)}
                onBlur={limitItems.field.onBlur}
              />
            </FormControl>
            <Button
              id="collectionManagementSubmitButton"
              formButton
              type="submit"
              buttonType="primary"
            >
              {t("save")}
            </Button>
          </BitForm>
        )}

        {!loading && (
          <DangerZone>
            <Button type="button" buttonType="danger" action={deleteOrganization}>
              {t("deleteOrganization")}
            </Button>
            <Button type="button" buttonType="danger" action={purgeVault}>
              {t("purgeVault")}
            </Button>
          </DangerZone>
        )}
      </Container>
    </>
  );
}
