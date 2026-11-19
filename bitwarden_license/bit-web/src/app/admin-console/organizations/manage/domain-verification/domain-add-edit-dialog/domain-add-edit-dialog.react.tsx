import { ChangeEvent, FormEvent, useMemo, useState } from "react";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { OrganizationDomainRequest } from "@bitwarden/common/admin-console/services/organization-domain/requests/organization-domain.request";
import { HttpStatusCode } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Badge,
  Button,
  ControlState,
  Dialog,
  DialogService,
  FormField,
  IconButton,
  Input,
  Link,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import type { DomainAddEditDialogData } from "./domain-add-edit-dialog.component";
import { isUniqueDomainName, isValidDomainName } from "./domain-validation";

type DomainError = { message: string };

/** React port of the add/claim domain dialog. The Angular dialog remains the flag-off rollback. */
export function DomainAddEditDialog() {
  const { t } = useI18n();
  const data = useDialogData<DomainAddEditDialogData>();
  const dialogRef = useDialogRef();
  const api = useService(OrgDomainApiServiceAbstraction);
  const domains = useService(OrgDomainServiceAbstraction);
  const validation = useService(ValidationService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);

  const [orgDomain, setOrgDomain] = useState<OrganizationDomainResponse | undefined>(
    data.orgDomain,
  );
  const [domainName, setDomainName] = useState(data.orgDomain?.domainName ?? "");
  const [txt, setTxt] = useState(data.orgDomain?.txt ?? "");
  const [domainNameReadonly, setDomainNameReadonly] = useState(data.orgDomain != null);
  const [touched, setTouched] = useState(false);
  const [rejectedDomainNames, setRejectedDomainNames] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const domainErrors = useMemo<Record<string, DomainError | true> | null>(() => {
    if (domainName.length === 0) return { required: true };
    if (!isValidDomainName(domainName)) {
      return { invalidDomainName: { message: t("invalidDomainNameClaimMessage") } };
    }
    if (orgDomain == null && !isUniqueDomainName(domainName, data.existingDomainNames)) {
      return { nonUniqueValue: { message: t("duplicateDomainError") } };
    }
    if (!isUniqueDomainName(domainName, rejectedDomainNames)) {
      return { nonUniqueValue: { message: t("domainNotAvailable", domainName) } };
    }
    if (serverError) return { errorPassthrough: { message: serverError } };
    return null;
  }, [data.existingDomainNames, domainName, orgDomain, rejectedDomainNames, serverError, t]);

  const domainControl: ControlState = {
    status: domainErrors ? "INVALID" : "VALID",
    touched,
    dirty: domainName !== (data.orgDomain?.domainName ?? ""),
    errors: domainErrors,
    required: true,
    requiredTrue: false,
    markAsUntouched: () => setTouched(false),
  };

  const formInvalid = domainErrors != null;

  const copyDnsTxt = () => {
    domains.copyDnsTxt(txt);
    toast.showToast({
      variant: "success",
      message: t("valueCopied", t("dnsTxtRecord")),
    });
  };

  const handleDomainSaveError = (error: unknown) => {
    if (
      error instanceof ErrorResponse &&
      error.statusCode === HttpStatusCode.Conflict &&
      error.message.includes("The domain is not available to be claimed")
    ) {
      setRejectedDomainNames((values) => [...values, domainName]);
      setServerError(undefined);
      setDomainNameReadonly(false);
      return;
    }
    validation.showError(error);
  };

  const saveDomain = async () => {
    setTouched(true);
    if (formInvalid) {
      toast.showToast({ variant: "error", message: t("domainFormInvalid") });
      return;
    }

    setDomainNameReadonly(true);
    try {
      const response = await api.post(
        data.organizationId,
        new OrganizationDomainRequest(domainName),
      );
      setOrgDomain(response);
      setTxt(response.txt);
      toast.showToast({ variant: "success", message: t("domainSaved") });
    } catch (error) {
      handleDomainSaveError(error);
    }
  };

  const updateOrgDomain = async (domain: OrganizationDomainResponse | undefined) => {
    if (domain) {
      await api.getByOrgIdAndOrgDomainId(data.organizationId, domain.id);
    }
  };

  const handleVerifyDomainError = (error: unknown) => {
    if (!(error instanceof ErrorResponse)) return;
    if (
      error.statusCode === HttpStatusCode.Conflict &&
      error.message.includes("The domain is not available to be claimed")
    ) {
      setServerError(t("domainNotAvailable", domainName));
    } else if (error.statusCode !== HttpStatusCode.Conflict) {
      validation.showError(error);
    }
  };

  const verifyDomain = async () => {
    if (formInvalid || orgDomain == null) {
      toast.showToast({ variant: "error", message: t("domainFormInvalid") });
      return;
    }

    try {
      const response = await api.verify(data.organizationId, orgDomain.id);
      setOrgDomain(response);
      if (response.verifiedDate) {
        toast.showToast({ variant: "success", message: t("domainClaimed") });
        await dialogRef.close();
      } else {
        setServerError(t("domainNotClaimed", domainName));
        setTouched(true);
        await updateOrgDomain(response);
      }
    } catch (error) {
      handleVerifyDomainError(error);
      await updateOrgDomain(orgDomain);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (orgDomain) await verifyDomain();
      else await saveDomain();
    } finally {
      setSubmitting(false);
    }
  };

  const deleteDomain = async () => {
    if (!orgDomain) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "removeDomain" },
      content: { key: "removeDomainWarning" },
      type: "warning",
    });
    if (!confirmed) return;
    await api.delete(data.organizationId, orgDomain.id);
    toast.showToast({ variant: "success", message: t("domainRemoved") });
    await dialogRef.close();
  };

  const status = orgDomain && (
    <Badge variant={orgDomain.verifiedDate ? "success" : "warning"}>
      {t(orgDomain.verifiedDate ? "domainStatusClaimed" : "domainStatusPending")}
    </Badge>
  );

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(orgDomain ? "claimDomain" : "addDomain")}
        titleContent={status}
        footer={
          <>
            <Button type="submit" buttonType="primary" loading={submitting}>
              {t(!orgDomain ? "next" : orgDomain.verifiedDate ? "reclaimDomain" : "claimDomain")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => {
                void dialogRef.close();
              }}
            >
              {t("cancel")}
            </Button>
            {orgDomain && (
              <IconButton
                className="tw-ml-auto"
                icon="bwi-trash"
                buttonType="dangerGhost"
                label={t("delete")}
                action={deleteDomain}
                type="button"
              />
            )}
          </>
        }
      >
        {orgDomain && !orgDomain.verifiedDate && (
          <div className="tw-space-y-2 tw-pb-4">
            <Typography as="p" variant="body1">
              {t("automaticDomainClaimProcess1")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("automaticDomainClaimProcess2")}{" "}
              <Link
                target="_blank"
                rel="noreferrer"
                href="https://bitwarden.com/help/claimed-accounts/"
                className="tw-inline-flex tw-items-center tw-gap-1"
                endIcon="bwi-external-link"
              >
                {t("accountOwnershipChange")}
              </Link>{" "}
              {t("automaticDomainClaimProcessEnd")}
            </Typography>
          </div>
        )}
        <FormField
          label={t("domainName")}
          control={domainControl}
          readOnly={domainNameReadonly}
          required
        >
          <Input
            autoFocus
            value={domainName}
            readOnly={domainNameReadonly}
            onBlur={() => setTouched(true)}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setDomainName(event.target.value);
              setServerError(undefined);
              setTouched(true);
            }}
          />
        </FormField>
        {orgDomain && (
          <FormField
            label={t("dnsTxtRecord")}
            hint={t("dnsTxtRecordInputHint")}
            readOnly
            suffix={
              <IconButton
                type="button"
                icon="bwi-clone"
                label={t("copyDnsTxtRecord")}
                onClick={copyDnsTxt}
              />
            }
          >
            <Input value={txt} readOnly />
          </FormField>
        )}
      </Dialog>
    </form>
  );
}
