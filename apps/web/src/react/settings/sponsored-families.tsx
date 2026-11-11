import { formatCurrency, formatDate, getCurrencySymbol } from "@angular/common";
import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { combineLatest, firstValueFrom, map, of, switchMap } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationSponsorshipApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-sponsorship-api.service.abstraction";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import { PlanSponsorshipType } from "@bitwarden/common/billing/enums";
import { PersonalSubscriptionPricingTierIds } from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import {
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Container,
  DialogService,
  FormField,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuTrigger,
  Select,
  SelectOption,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  Typography,
  ValidatorFn,
  Validators,
  useBitField,
  useBitForm,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { FreeFamiliesPolicyService } from "../../app/billing/services/free-families-policy.service";
import { WebHeader } from "../web-header";

type SponsorshipForm = { selectedSponsorshipOrgId: string | null; sponsorshipEmail: string | null };

const MM_DD_YYYY = "MM/dd/yyyy";

/** Angular `CurrencyPipe.transform(value, "USD", "symbol", digits)` with the app `LOCALE_ID`. */
function formatUsd(value: number, locale: string, digitsInfo: string): string {
  try {
    return formatCurrency(
      value,
      locale,
      getCurrencySymbol("USD", "wide", locale),
      "USD",
      digitsInfo,
    );
  } catch {
    return `$${value}`;
  }
}

/**
 * Status of one sponsoring organization, in priority order (see `SponsoringOrgRowComponent`):
 * RevokeWhenExpired, RequestRemoved, Active, Sent, Requested.
 */
export function sponsorshipStatus(
  org: Pick<
    Organization,
    "familySponsorshipToDelete" | "familySponsorshipValidUntil" | "familySponsorshipLastSyncDate"
  >,
  isSelfHosted: boolean,
  locale: string,
  t: (key: string, ...args: unknown[]) => string,
): string {
  const toBeDeleted = org.familySponsorshipToDelete;
  const validUntil = org.familySponsorshipValidUntil;
  if (toBeDeleted) {
    return validUntil
      ? t("revokeWhenExpired", formatDate(validUntil, MM_DD_YYYY, locale))
      : t("requestRemoved");
  }
  if (validUntil) return t("active");
  if (!isSelfHosted || org.familySponsorshipLastSyncDate) return t("sent");
  return t("requested");
}

/** React port of `tr[sponsoring-org-row]` (`sponsoring-org-row.component.ts`). */
export function SponsoringOrgRow({
  sponsoringOrg,
  isSelfHosted = false,
  onSponsorshipRemoved,
}: {
  sponsoringOrg: Organization;
  isSelfHosted?: boolean;
  onSponsorshipRemoved: () => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const policies = useService(PolicyService);
  const accounts = useService(AccountService);
  const sponsorshipApi = useService(OrganizationSponsorshipApiServiceAbstraction);
  const pricing = useService(SubscriptionPricingServiceAbstraction);

  const locale$ = useMemo(() => i18n.locale$ ?? of(""), [i18n]);
  const locale = useObservable(locale$, "");
  const orgId = sponsoringOrg.id;
  const policyEnabled$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policiesByType$(PolicyType.FreeFamiliesSponsorship, userId)),
        map(
          (list) =>
            Array.isArray(list) &&
            list.some((policy) => policy.organizationId === orgId && policy.enabled),
        ),
      ),
    [accounts, policies, orgId],
  );
  // `| async` starts as null, which hides the resend item until the policy check resolves.
  const isFreeFamilyPolicyEnabled = useObservable<boolean | null>(policyEnabled$, null);

  const statusMessage = sponsorshipStatus(sponsoringOrg, isSelfHosted, locale, t);
  const statusClass = sponsoringOrg.familySponsorshipToDelete
    ? "tw-text-danger"
    : "tw-text-success";
  const friendlyName = sponsoringOrg.familySponsorshipFriendlyName;

  const resendEmail = async () => {
    await sponsorshipApi.postResendOwnSponsorshipOffer(orgId);
    toast.showToast({ variant: "success", title: undefined, message: t("emailSent") });
  };

  const doRevokeSponsorship = async () => {
    const tiers = await firstValueFrom(pricing.getPersonalSubscriptionPricingTiers$());
    const familiesTier = tiers.find(
      (tier) => tier.id === PersonalSubscriptionPricingTierIds.Families,
    );
    const annualPrice = familiesTier?.passwordManager.annualPrice ?? 0;
    const digitsInfo = Number.isInteger(annualPrice) ? "1.0-0" : "1.2-2";
    const formattedPrice = formatUsd(annualPrice, i18n.translationLocale, digitsInfo);

    const content = sponsoringOrg.familySponsorshipValidUntil
      ? t(
          "revokeSponsorshipAcceptedWithPriceConfirmation",
          friendlyName,
          formattedPrice,
          formatDate(sponsoringOrg.familySponsorshipValidUntil, MM_DD_YYYY, locale),
        )
      : t("updatedRevokeSponsorshipConfirmationForSentSponsorship", friendlyName);

    const confirmed = await dialogs.openSimpleDialog({
      title: `${t("removeSponsorship")}?`,
      content,
      acceptButtonText: { key: "remove" },
      type: "warning",
    });
    if (!confirmed) return;

    await sponsorshipApi.deleteRevokeSponsorship(orgId);
    toast.showToast({ variant: "success", title: undefined, message: t("reclaimedFreePlan") });
    onSponsorshipRemoved();
  };

  const revokeSponsorship = async () => {
    try {
      await doRevokeSponsorship();
    } catch (e) {
      log.error(e);
    }
  };

  const showResend =
    !isSelfHosted && !sponsoringOrg.familySponsorshipValidUntil && !isFreeFamilyPolicyEnabled;

  return (
    <TableRow alignContent="middle">
      <TableCell>{friendlyName}</TableCell>
      <TableCell>{sponsoringOrg.name}</TableCell>
      <TableCell>
        <span className={statusClass}>{statusMessage}</span>
      </TableCell>
      <TableCell>
        {/* Angular keeps the menu declared but has no trigger for rows pending deletion. */}
        {!sponsoringOrg.familySponsorshipToDelete && (
          <MenuTrigger
            menu={
              <Menu>
                {showResend && (
                  <MenuItem
                    aria-label={t("resendEmailLabel", friendlyName)}
                    onClick={() => {
                      void resendEmail();
                    }}
                  >
                    {t("resendEmail")}
                  </MenuItem>
                )}
                <MenuItem
                  variant="danger"
                  aria-label={t("revokeAccountMessage", friendlyName)}
                  onClick={() => {
                    void revokeSponsorship();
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
              buttonType="primaryGhost"
              label={t("options")}
            />
          </MenuTrigger>
        )}
      </TableCell>
    </TableRow>
  );
}

/** React port of `app-sponsored-families` (`billing/settings/sponsored-families.component.ts`). */
export function SponsoredFamiliesPage() {
  const { t } = useI18n();
  const api = useService(ApiService);
  const platform = useService(PlatformUtilsService);
  const sync = useService(SyncService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const policies = useService(PolicyService);
  const freeFamilies = useService(FreeFamiliesPolicyService);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  // `vfo1I18n: newKey` picks the new key when the VFO1 terminology flag is on.
  const tv = (legacy: string, next: string) => t(vfo1 ? next : legacy);

  const activeEmail$ = useMemo(
    () => accounts.activeAccount$.pipe(map((account) => account?.email)),
    [accounts],
  );
  const activeEmail = useObservable<string | undefined>(activeEmail$, undefined);

  const userId$ = useMemo(() => getUserId(accounts.activeAccount$), [accounts]);
  const available$ = useMemo(
    () =>
      userId$.pipe(
        switchMap((userId) =>
          combineLatest([
            organizations.organizations$(userId),
            policies.policiesByType$(PolicyType.FreeFamiliesSponsorship, userId),
          ]),
        ),
        map(([orgs, list]) =>
          orgs
            .filter((org) => org.familySponsorshipAvailable)
            .filter(
              (org) => !list.some((policy) => policy.organizationId === org.id && policy.enabled),
            ),
        ),
      ),
    [userId$, organizations, policies],
  );
  const active$ = useMemo(
    () =>
      userId$.pipe(
        switchMap((userId) => organizations.organizations$(userId)),
        map((orgs) =>
          orgs.filter((o) => o.familySponsorshipFriendlyName !== null && !o.isAdminInitiated),
        ),
      ),
    [userId$, organizations],
  );
  // `| async` yields null until the first emission, so nothing renders before ngOnInit wires it.
  const availableOrgs = useObservable<Organization[] | null>(available$, null);
  const activeOrgs = useObservable<Organization[] | null>(active$, null);

  const [loading, setLoading] = useState(false);
  // Angular creates the org observables only after the access check resolves.
  const [accessChecked, setAccessChecked] = useState(false);

  useEffect(() => {
    let current = true;
    void firstValueFrom(freeFamilies.showFreeFamilies$).then((show) => {
      if (!current) return;
      if (show) setAccessChecked(true);
      else void navigate("/");
    });
    return () => {
      current = false;
    };
  }, [freeFamilies, navigate]);

  const form = useBitForm<SponsorshipForm>({
    mode: "all",
    defaultValues: { selectedSponsorshipOrgId: "", sponsorshipEmail: "" },
  });
  const { setValue, reset } = form;

  // `availableSponsorshipOrgs$` subscription: auto-select the only org on every emission.
  useEffect(() => {
    if (availableOrgs?.length === 1) {
      setValue("selectedSponsorshipOrgId", availableOrgs[0].id, { shouldValidate: true });
    }
  }, [availableOrgs, setValue]);

  const selectedOrg = useBitField({
    control: form.control,
    name: "selectedSponsorshipOrgId",
    validators: [Validators.required],
  });

  /**
   * `Validators.email` errors are replaced with `[{ message: invalidEmail }]` (the valueChanges
   * subscription), and the async self-sponsorship check runs only once the sync validators pass.
   */
  const emailValidators = useMemo<ValidatorFn[]>(() => {
    const replaceEmailError: ValidatorFn = (control) =>
      Validators.email(control) ? { 0: { message: t("invalidEmail") } } : null;
    const notSelf: ValidatorFn = (control) => {
      if (Validators.required(control) || Validators.email(control)) return null;
      if (activeEmail == null) return null;
      const value = String(control.value ?? "");
      return value.toLowerCase() === activeEmail.toLowerCase()
        ? { errors: { message: t("cannotSponsorSelf") } }
        : null;
    };
    return [Validators.required, replaceEmailError, notSelf];
  }, [activeEmail, t]);
  const email = useBitField({
    control: form.control,
    name: "sponsorshipEmail",
    validators: emailValidators,
  });

  const forceReload = async () => {
    setLoading(true);
    await sync.fullSync(true);
    setLoading(false);
  };

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const values = form.getValues();
    await api.postCreateSponsorship(values.selectedSponsorshipOrgId as string, {
      sponsoredEmail: values.sponsorshipEmail as string,
      planSponsorshipType: PlanSponsorshipType.FamiliesForEnterprise,
      friendlyName: values.sponsorshipEmail as string,
    });
    toast.showToast({ variant: "success", title: null as never, message: t("sponsorshipCreated") });
    // `FormGroup.reset()` without arguments sets every control to null.
    reset({ selectedSponsorshipOrgId: null, sponsorshipEmail: null });
    await forceReload();
  };

  const isSelfHosted = platform.isSelfHost();

  const breadcrumbs = vfo1 ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("sponsoredFamilies")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t("sponsoredFamilies")} breadcrumbs={breadcrumbs} />
      <Container>
        {loading ? (
          <>
            <i className="bwi bwi-spinner bwi-spin tw-text-muted" title={t("loading")}></i>
            <span className="tw-sr-only">{t("loading")}</span>
          </>
        ) : (
          <>
            <Typography as="p" variant="body1">
              {tv("sponsoredFamiliesEligible", "sponsoredFamiliesEligibleV2")}
            </Typography>
            <Typography variant="body1">
              {tv("sponsoredFamiliesIncludeMessage", "sponsoredFamiliesIncludeMessageV2")}:
              <ul className="tw-list-outside">
                <li>{t("sponsoredFamiliesPremiumAccess")}</li>
                <li>
                  {tv(
                    "sponsoredFamiliesSharedCollectionsForFamilyMembers",
                    "sponsoredFamiliesSharedFoldersForFamilyMembers",
                  )}
                </li>
              </ul>
            </Typography>
            {accessChecked && availableOrgs && availableOrgs.length > 0 && (
              <BitForm form={form} onSubmit={submit}>
                <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                  <div className="tw-col-span-7">
                    <FormField
                      label={t("familiesSponsoringOrgSelect")}
                      control={selectedOrg.control}
                    >
                      <Select<string | null>
                        id="availableSponsorshipOrg"
                        value={selectedOrg.field.value}
                        onChange={(value) => selectedOrg.field.onChange(value ?? null)}
                        onBlur={selectedOrg.field.onBlur}
                      >
                        <SelectOption value={null} label={`--${t("select")}--`} disabled />
                        {availableOrgs.map((org) => (
                          <SelectOption key={org.id} value={org.id} label={org.name} />
                        ))}
                      </Select>
                    </FormField>
                  </div>
                  <div className="tw-col-span-7">
                    <FormField label={`${t("sponsoredFamiliesEmail")}:`} control={email.control}>
                      <Input
                        {...email.field}
                        value={email.field.value ?? ""}
                        inputMode="email"
                        aria-invalid={email.control.status === "INVALID"}
                        // `appInputStripSpaces`
                        onChange={(event: ChangeEvent<HTMLInputElement>) =>
                          email.field.onChange(event.currentTarget.value.replace(/\s+/g, ""))
                        }
                      />
                    </FormField>
                  </div>
                  <div className="tw-col-span-7">
                    <Button formButton buttonType="primary" type="submit">
                      {t("redeem")}
                    </Button>
                  </div>
                </div>
              </BitForm>
            )}
            {accessChecked && activeOrgs && activeOrgs.length > 0 && (
              <>
                <Table
                  header={
                    <tr>
                      <TableHeaderCell>{t("recipient")}</TableHeaderCell>
                      <TableHeaderCell>{t("sponsoringOrg")}</TableHeaderCell>
                      <TableHeaderCell>{t("status")}</TableHeaderCell>
                      <TableHeaderCell></TableHeaderCell>
                    </tr>
                  }
                >
                  {activeOrgs.map((org) => (
                    <SponsoringOrgRow
                      key={org.id}
                      sponsoringOrg={org}
                      isSelfHosted={isSelfHosted}
                      onSponsorshipRemoved={() => void forceReload()}
                    />
                  ))}
                </Table>
                <hr />
                <Typography as="p" variant="body2">
                  {t("sponsoredFamiliesLeaveCopy")}
                </Typography>
              </>
            )}
          </>
        )}
      </Container>
    </>
  );
}
