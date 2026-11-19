import { formatDate } from "@angular/common";
import { useEffect, useMemo, useRef, useState } from "react";
import { map, switchMap } from "rxjs";

import { DomainIcon } from "@bitwarden/assets/svg";
import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { HttpStatusCode } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Badge,
  Button,
  DialogService,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Spinner,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import type { DomainAddEditDialogData } from "./domain-add-edit-dialog/domain-add-edit-dialog.component";
import { DomainAddEditDialog } from "./domain-add-edit-dialog/domain-add-edit-dialog.react";

function mediumDate(value: string | undefined, locale: string): string {
  if (!value) return "";
  return formatDate(value, "medium", locale);
}

/** React port of the organization claimed-domains page. */
export function DomainVerificationPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId | undefined;
  const api = useService(OrgDomainApiServiceAbstraction);
  const domainService = useService(OrgDomainServiceAbstraction);
  const account = useService(AccountService);
  const policies = useService(PolicyService);
  const dialogs = useService(DialogService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);
  const [loading, setLoading] = useState(true);
  const loadQueue = useRef<Promise<void>>(Promise.resolve());
  const orgDomains$ = useMemo(
    () => domainService.orgDomains$.pipe(map((values) => [...values])),
    [domainService],
  );
  const orgDomains = useObservable(orgDomains$, []);

  useEffect(() => {
    if (!organizationId) return;
    let current = true;
    setLoading(true);
    loadQueue.current = loadQueue.current.then(async () => {
      await api.getAllByOrgId(organizationId);
      if (current) setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [api, organizationId]);

  const currentPolicies$ = useMemo(
    () =>
      account.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policies$(userId)),
      ),
    [account, policies],
  );
  const currentPolicies = useObservable(currentPolicies$, []);
  const singleOrgPolicyEnabled = currentPolicies.some(
    (policy) =>
      policy.type === PolicyType.SingleOrg &&
      policy.organizationId === organizationId &&
      policy.enabled,
  );
  const showSingleOrgWarning =
    !singleOrgPolicyEnabled && orgDomains.every((domain) => domain.verifiedDate === null);

  const dialogData = (orgDomain?: OrganizationDomainResponse): DomainAddEditDialogData => ({
    organizationId: organizationId as OrganizationId,
    orgDomain,
    existingDomainNames: orgDomains.map((domain) => domain.domainName),
  });

  const openDomainDialog = async (data: DomainAddEditDialogData) => {
    dialogs.open(DomainAddEditDialog, { data });
  };

  const addDomain = async () => {
    if (!organizationId) return;
    const data = dialogData();
    if (showSingleOrgWarning) {
      await dialogs.openSimpleDialog({
        title: { key: "claim-domain-single-org-warning" },
        content: { key: "single-org-revoked-user-warning" },
        cancelButtonText: { key: "cancel" },
        acceptButtonText: { key: "confirm" },
        acceptAction: () => openDomainDialog(data),
        type: "info",
      });
      return;
    }
    await openDomainDialog(data);
  };

  const copyDnsTxt = (dnsTxt: string) => {
    domainService.copyDnsTxt(dnsTxt);
    toast.showToast({ variant: "success", message: t("valueCopied", t("dnsTxtRecord")) });
  };

  const updateOrgDomain = async (orgDomainId: string) => {
    if (organizationId) {
      await api.getByOrgIdAndOrgDomainId(organizationId, orgDomainId);
    }
  };

  const handleVerifyDomainError = (error: unknown, domainName: string) => {
    if (!(error instanceof ErrorResponse)) return;
    if (
      error.statusCode === HttpStatusCode.Conflict &&
      error.message.includes("The domain is not available to be claimed")
    ) {
      toast.showToast({ variant: "error", message: t("domainNotAvailable", domainName) });
    } else if (error.statusCode !== HttpStatusCode.Conflict) {
      validation.showError(error);
    }
  };

  const verifyDomain = async (domain: OrganizationDomainResponse) => {
    if (!organizationId) return;
    try {
      const response = await api.verify(organizationId, domain.id);
      if (response.verifiedDate) {
        toast.showToast({ variant: "success", message: t("domainClaimed") });
      } else {
        toast.showToast({ variant: "error", message: t("domainNotClaimed", domain.domainName) });
        await updateOrgDomain(domain.id);
      }
    } catch (error) {
      handleVerifyDomainError(error, domain.domainName);
      await updateOrgDomain(domain.id);
    }
  };

  const deleteDomain = async (domain: OrganizationDomainResponse) => {
    if (!organizationId) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "removeDomain" },
      content: { key: "removeDomainWarning" },
      type: "warning",
    });
    if (!confirmed) return;
    await api.delete(organizationId, domain.id);
    toast.showToast({ variant: "success", message: t("domainRemoved") });
  };

  const header = (
    <tr>
      <TableHeaderCell>{t("name")}</TableHeaderCell>
      <TableHeaderCell>{t("status")}</TableHeaderCell>
      <TableHeaderCell>{t("lastChecked")}</TableHeaderCell>
      <TableHeaderCell className="tw-text-right">{t("options")}</TableHeaderCell>
    </tr>
  );

  return (
    <>
      <WebHeader title={t("claimedDomains")}>
        {!loading && (
          <Button
            type="button"
            buttonType="primary"
            startIcon="bwi-plus"
            onClick={(): void => {
              void addDomain();
            }}
          >
            {t("addDomain")}
          </Button>
        )}
      </WebHeader>
      <Typography as="p" variant="body1" className="tw-text-main tw-max-w-4xl">
        {t("claimedDomainsDescription")}{" "}
        <Link
          target="_blank"
          rel="noreferrer"
          aria-label={t("learnMore")}
          href="https://bitwarden.com/help/claimed-accounts/"
          startIcon="bwi-question-circle"
        />
      </Typography>
      {loading ? (
        <div>
          <Spinner /> <span className="tw-sr-only">{t("loading")}</span>
        </div>
      ) : (
        <>
          <div className="tw-flex tw-flex-row">
            <Table data={orgDomains} header={header} className="tw-w-full tw-table-auto">
              {orgDomains.map((domain) => (
                <TableRow key={domain.id}>
                  <TableCell>
                    <Link
                      as="button"
                      type="button"
                      onClick={(): void => {
                        dialogs.open(DomainAddEditDialog, { data: dialogData(domain) });
                      }}
                    >
                      {domain.domainName}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={domain.verifiedDate ? "success" : "warning"}>
                      {t(domain.verifiedDate ? "domainStatusClaimed" : "domainStatusPending")}
                    </Badge>
                  </TableCell>
                  <TableCell className="tw-text-muted">
                    {mediumDate(domain.lastCheckedDate, i18n.translationLocale)}
                  </TableCell>
                  <TableCell className="tw-text-right">
                    <MenuTrigger
                      menu={
                        <Menu ariaLabel={t("options")}>
                          <MenuItem
                            start={<i className="bwi bwi-fw bwi-clone" aria-hidden="true" />}
                            onClick={() => copyDnsTxt(domain.txt)}
                          >
                            {t("copyDnsTxtRecord")}
                          </MenuItem>
                          <MenuItem
                            start={<i className="bwi bwi-fw bwi-check" aria-hidden="true" />}
                            onClick={(): void => {
                              void verifyDomain(domain);
                            }}
                          >
                            {t("claimDomain")}
                          </MenuItem>
                          <MenuItem
                            variant="danger"
                            start={<i className="bwi bwi-fw bwi-close" aria-hidden="true" />}
                            onClick={(): void => {
                              void deleteDomain(domain);
                            }}
                          >
                            {t("remove")}
                          </MenuItem>
                        </Menu>
                      }
                    >
                      <IconButton
                        type="button"
                        icon="bwi-ellipsis-v"
                        label={t("options")}
                        className="tw-border-none tw-bg-transparent tw-text-main"
                      />
                    </MenuTrigger>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </div>
          {orgDomains.length === 0 && (
            <div className="tw-mt-6 tw-flex tw-flex-col tw-items-center tw-justify-center">
              <StatusLockup
                graphic={<Svg content={DomainIcon} />}
                title={t("noDomains")}
                description={t("noDomainsSubText")}
                button={
                  <Button
                    type="button"
                    buttonType="secondary"
                    onClick={(): void => {
                      void addDomain();
                    }}
                  >
                    {t("addDomain")}
                  </Button>
                }
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
