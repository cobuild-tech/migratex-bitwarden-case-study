import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderUserType } from "@bitwarden/common/admin-console/enums";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { UpdateProviderOrganizationRequest } from "@bitwarden/common/admin-console/models/request/update-provider-organization.request";
import { AddableOrganizationResponse } from "@bitwarden/common/admin-console/models/response/addable-organization.response";
import { ProviderOrganizationOrganizationDetailsResponse } from "@bitwarden/common/admin-console/models/response/provider/provider-organization.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { ProviderPlanResponse } from "@bitwarden/common/billing/models/response/provider-subscription-response";
import {
  Avatar,
  Badge,
  BitForm,
  Button,
  Dialog,
  DialogService,
  FormField,
  Input,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  Validators,
  cx,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";

import { WebProviderService } from "../services/web-provider.service";

export type ClientDialogResult = "closed" | "submitted";

/**
 * `WebProviderService` is provided by `ProvidersModule`, not the root injector. Angular dialogs inherit
 * the opening page's module injector; React dialogs render under the root locator, so the page passes
 * the instance it resolved through the route injector.
 */
type CreateClientDialogData = {
  providerId: string;
  plans: PlanResponse[];
  webProvider: WebProviderService;
};
type AddExistingOrganizationDialogData = { provider: Provider; webProvider: WebProviderService };
type ManageClientNameDialogData = {
  providerId: string;
  organization: { id: string; name: string; seats: number };
};
type ManageClientSubscriptionDialogData = {
  organization: ProviderOrganizationOrganizationDetailsResponse;
  provider: Provider;
};

export function openCreateClientDialog(dialogs: DialogService, data: CreateClientDialogData) {
  return dialogs.open<ClientDialogResult, CreateClientDialogData>(CreateClientDialog, { data });
}

export function openAddExistingOrganizationDialog(
  dialogs: DialogService,
  data: AddExistingOrganizationDialogData,
) {
  return dialogs.open<ClientDialogResult, AddExistingOrganizationDialogData>(
    AddExistingOrganizationDialog,
    { data },
  );
}

export function openManageClientNameDialog(
  dialogs: DialogService,
  data: ManageClientNameDialogData,
) {
  return dialogs.open<ClientDialogResult, ManageClientNameDialogData>(ManageClientNameDialog, {
    data,
  });
}

export function openManageClientSubscriptionDialog(
  dialogs: DialogService,
  data: ManageClientSubscriptionDialogData,
) {
  return dialogs.open<ClientDialogResult, ManageClientSubscriptionDialogData>(
    ManageClientSubscriptionDialog,
    { data },
  );
}

type PlanCard = {
  name: string;
  monthlyCost: number;
  type: PlanType;
  plan: PlanResponse;
};

export function providerPlanCards(
  providerPlans: ProviderPlanResponse[],
  plans: PlanResponse[],
  discountPercentage: number | null | undefined,
  translate: (key: string) => string,
): PlanCard[] {
  const discountFactor = discountPercentage ? (100 - discountPercentage) / 100 : 1;
  return providerPlans.flatMap((providerPlan) => {
    const plan = plans.find((candidate) => candidate.type === providerPlan.type);
    if (!plan) return [];
    const name =
      plan.productTier === ProductTierType.Teams
        ? translate("planNameTeams")
        : plan.productTier === ProductTierType.Enterprise
          ? translate("planNameEnterprise")
          : undefined;
    if (!name) return [];
    const cost = plan.PasswordManager.providerPortalSeatPrice * discountFactor;
    return [{ name, monthlyCost: plan.isAnnual ? cost / 12 : cost, type: plan.type, plan }];
  });
}

function numberInput(field: { onChange: (value: number | null) => void }) {
  return (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.valueAsNumber;
    field.onChange(Number.isNaN(value) ? null : value);
  };
}

export function CreateClientDialog() {
  const { t } = useI18n();
  const data = useDialogData<CreateClientDialogData>();
  const ref = useDialogRef<ClientDialogResult>();
  const billingApi = useService(BillingApiServiceAbstraction);
  const { webProvider } = data;
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const [loading, setLoading] = useState(true);
  const [providerPlans, setProviderPlans] = useState<ProviderPlanResponse[]>([]);
  const [discount, setDiscount] = useState<number | null>();
  const [selectedType, setSelectedType] = useState<PlanType>();

  const form = useBitForm<{
    organizationName: string;
    clientOwnerEmail: string;
    seats: number | null;
  }>({
    mode: "all",
    defaultValues: { organizationName: "", clientOwnerEmail: "", seats: 1 },
  });
  const organizationName = useBitField({
    control: form.control,
    name: "organizationName",
    validators: [Validators.required, Validators.maxLength(50)],
  });
  const clientOwnerEmail = useBitField({
    control: form.control,
    name: "clientOwnerEmail",
    validators: [Validators.required, Validators.email],
  });
  const seats = useBitField({
    control: form.control,
    name: "seats",
    validators: [Validators.required, Validators.min(1)],
  });

  useEffect(() => {
    let active = true;
    void billingApi.getProviderSubscription(data.providerId).then((response) => {
      if (!active) return;
      setProviderPlans(response?.plans ?? []);
      setDiscount(response.discountPercentage);
      setSelectedType(response?.plans?.[0]?.type);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [billingApi, data.providerId]);

  const cards = useMemo(
    () => providerPlanCards(providerPlans, data.plans, discount, t),
    [data.plans, discount, providerPlans, t],
  );
  const selected = cards.find((card) => card.type === selectedType);
  const selectedProviderPlan = selected
    ? providerPlans.find((plan) => plan.planName === selected.plan.name)
    : undefined;
  const requestedSeats = seats.field.value ?? 0;
  const openSeats = selectedProviderPlan
    ? selectedProviderPlan.seatMinimum - selectedProviderPlan.assignedSeats
    : 0;
  const unassignedSeats = Math.max(0, openSeats - requestedSeats);
  const additionalSeatsPurchased = selectedProviderPlan
    ? Math.max(
        0,
        selectedProviderPlan.purchasedSeats > 0
          ? requestedSeats
          : requestedSeats + selectedProviderPlan.assignedSeats - selectedProviderPlan.seatMinimum,
      )
    : 0;

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger()) || !selected || seats.field.value == null) return;
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    await webProvider.createClientOrganization(
      data.providerId,
      organizationName.field.value,
      clientOwnerEmail.field.value,
      selected.type,
      seats.field.value,
      userId,
    );
    toast.showToast({ variant: "success", title: "", message: t("createdNewClient") });
    await ref.close("submitted");
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        loading={loading}
        title={t("newClientOrganization")}
        footer={
          <>
            <Button formButton type="submit" buttonType="primary">
              {t("addOrganization")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => {
                void ref.close("closed");
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <p>{t("createNewClientToManageAsProvider")}</p>
        <div className="tw-mb-3">
          <span className="tw-text-lg tw-pr-1">{t("selectAPlan")}</span>
          {discount ? <Badge variant="success">{t("providerDiscount", discount)}</Badge> : null}
        </div>
        <div className="tw-grid tw-grid-flow-col tw-auto-cols-[minmax(0,_2fr)] tw-gap-4 tw-mb-4">
          {cards.map((card) => {
            const isSelected = card.type === selectedType;
            return (
              // Parity: Angular renders a focusable <div> with (click) only, so Enter/Space don't
              // select a plan (quirk kept). Classes mirror PlanCard.getContainerClasses().
              <div
                key={card.type}
                className={cx(
                  isSelected
                    ? "tw-group/plan-card-container tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-primary-600 hover:tw-border-primary-700 focus:tw-border-2 focus:tw-border-primary-700 focus:tw-rounded-lg"
                    : "tw-cursor-pointer tw-block tw-rounded tw-border tw-border-solid tw-border-secondary-300 hover:tw-border-text-main focus:tw-border-2 focus:tw-border-primary-700",
                )}
                onClick={() => setSelectedType(card.type)}
                tabIndex={0}
              >
                <div className="tw-relative">
                  {isSelected && (
                    <div className="tw-bg-primary-600 tw-text-center !tw-text-contrast tw-text-sm tw-font-medium tw-py-1 group-hover/plan-card-container:tw-bg-primary-700">
                      {t("selected")}
                    </div>
                  )}
                  <div className={cx("tw-pl-5 tw-py-4 tw-pr-4", !isSelected && "tw-pt-10")}>
                    <h3 className="tw-text-2xl tw-font-medium tw-uppercase">{card.name}</h3>
                    <span className="tw-text-2xl tw-font-medium">
                      {new Intl.NumberFormat(undefined, {
                        style: "currency",
                        currency: "USD",
                      }).format(card.monthlyCost)}
                    </span>
                    <span className="tw-text-sm tw-font-medium">
                      / {t(card.plan.isAnnual ? "monthPerMemberBilledAnnually" : "monthPerMember")}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-4">
          <FormField label={t("organizationName")} control={organizationName.control}>
            <Input type="text" {...organizationName.field} />
          </FormField>
          <FormField label={t("clientOwnerEmail")} control={clientOwnerEmail.control}>
            <Input type="text" {...clientOwnerEmail.field} />
          </FormField>
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-4">
          <FormField
            label={t("seats")}
            control={seats.control}
            hint={
              <span className="tw-grid tw-gap-1">
                <span>
                  {unassignedSeats} {t("unassignedSeatsDescription").toLowerCase()}
                </span>
                {additionalSeatsPurchased > 0 && (
                  <span>
                    {additionalSeatsPurchased} {t("purchaseSeatDescription").toLowerCase()}
                  </span>
                )}
              </span>
            }
          >
            <Input
              type="number"
              min={1}
              {...seats.field}
              value={seats.field.value ?? ""}
              onChange={numberInput(seats.field)}
            />
          </FormField>
        </div>
      </Dialog>
    </BitForm>
  );
}

export function AddExistingOrganizationDialog() {
  const { t } = useI18n();
  const { provider, webProvider } = useDialogData<AddExistingOrganizationDialogData>();
  const ref = useDialogRef<ClientDialogResult>();
  const providerApi = useService(ProviderApiServiceAbstraction);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const [organizations, setOrganizations] = useState<AddableOrganizationResponse[]>([]);
  const [selected, setSelected] = useState<AddableOrganizationResponse>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void providerApi.getProviderAddableOrganizations(provider.id).then((response) => {
      if (active) {
        setOrganizations(response);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [provider.id, providerApi]);

  const submit = async () => {
    if (!selected) return;
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    await webProvider.addOrganizationToProvider(provider.id, selected.id, userId);
    toast.showToast({ variant: "success", title: "", message: t("addedExistingOrganization") });
    await ref.close("submitted");
  };

  return (
    <Dialog
      loading={loading}
      title={t("addExistingOrganization")}
      footer={
        <>
          {selected && (
            <Button type="button" buttonType="primary" action={submit}>
              {t("addOrganization")}
            </Button>
          )}
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => {
              void ref.close("closed");
            }}
          >
            {t("close")}
          </Button>
        </>
      }
    >
      {!selected ? (
        <>
          <p>{t("selectOrganizationProviderPortal")}</p>
          <Table
            header={
              <tr>
                <TableHeaderCell colSpan={2}>{t("name")}</TableHeaderCell>
                <TableHeaderCell>{t("assigned")}</TableHeaderCell>
                <TableHeaderCell />
              </tr>
            }
          >
            {organizations.map((organization) => (
              <TableRow
                key={organization.id}
                className={organization.disabled ? "tw-text-muted" : undefined}
              >
                <TableCell className="tw-w-8">
                  <Avatar text={organization.name} id={organization.id} />
                </TableCell>
                <TableCell>
                  {organization.name}
                  {organization.disabled && (
                    <div className="tw-text-xs">{t("assignedExceedsAvailable")}</div>
                  )}
                </TableCell>
                <TableCell>{organization.seats}</TableCell>
                <TableCell className="tw-text-right">
                  <Button
                    type="button"
                    buttonType="secondary"
                    disabled={organization.disabled}
                    onClick={() => setSelected(organization)}
                  >
                    {t("next")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </Table>
          {organizations.length === 0 && (
            <p className="tw-text-muted tw-mt-2">{t("noOrganizations")}</p>
          )}
        </>
      ) : (
        <>
          <p>{t("yourProviderSubscriptionCredit")}</p>
          <p>{t("doYouWantToAddThisOrg", provider.name)}</p>
          <div className="tw-flex tw-flex-col">
            <div>
              {t("organization")}: {selected.name}
            </div>
            <div>
              {t("billingPlan")}: {selected.plan}
            </div>
            <div>
              {t("assignedSeats")}: {selected.seats}
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}

export function ManageClientNameDialog() {
  const { t } = useI18n();
  const data = useDialogData<ManageClientNameDialogData>();
  const ref = useDialogRef<ClientDialogResult>();
  const providerApi = useService(ProviderApiServiceAbstraction);
  const toast = useService(ToastService);
  const form = useBitForm<{ name: string }>({
    mode: "all",
    defaultValues: { name: data.organization.name },
  });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required],
  });

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    await providerApi.updateProviderOrganization(
      data.providerId,
      data.organization.id,
      new UpdateProviderOrganizationRequest({
        assignedSeats: data.organization.seats,
        name: name.field.value,
      }),
    );
    toast.showToast({ variant: "success", message: t("updatedOrganizationName") });
    await ref.close("submitted");
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("updateName")}
        subtitle={data.organization.name}
        footer={
          <>
            <Button formButton type="submit" buttonType="primary">
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => {
                void ref.close("closed");
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <FormField label={t("organizationName")} control={name.control}>
          <Input type="text" {...name.field} />
        </FormField>
      </Dialog>
    </BitForm>
  );
}

export type SeatSummary = {
  openSeats: number;
  unassignedSeats: number;
  additionalSeatsPurchased: number;
  purchasedSeatsRemoved: number;
};

export function seatSummary(
  organizationSeats: number,
  requestedSeats: number,
  plan?: ProviderPlanResponse,
): SeatSummary {
  const openSeats = plan ? plan.seatMinimum - plan.assignedSeats : 0;
  const difference = requestedSeats - organizationSeats;
  const additionalSeatsPurchased = plan
    ? plan.purchasedSeats > 0
      ? difference
      : difference - openSeats
    : difference;
  return {
    openSeats,
    unassignedSeats: Math.max(0, openSeats - difference),
    additionalSeatsPurchased,
    purchasedSeatsRemoved: Math.min(plan?.purchasedSeats ?? 0, organizationSeats - requestedSeats),
  };
}

export function ManageClientSubscriptionDialog() {
  const { t } = useI18n();
  const { organization, provider } = useDialogData<ManageClientSubscriptionDialogData>();
  const ref = useDialogRef<ClientDialogResult>();
  const billingApi = useService(BillingApiServiceAbstraction);
  const providerApi = useService(ProviderApiServiceAbstraction);
  const notifications = useService(BillingNotificationService);
  const [loading, setLoading] = useState(true);
  const [providerPlan, setProviderPlan] = useState<ProviderPlanResponse>();
  const organizationSeats = organization.seats ?? 0;
  const isProviderAdmin = provider.type === ProviderUserType.ProviderAdmin;

  useEffect(() => {
    let active = true;
    void billingApi
      .getProviderSubscription(provider.id)
      .then(
        (response) => {
          if (active)
            setProviderPlan(response.plans.find((plan) => plan.planName === organization.plan));
        },
        (error: unknown) => notifications.handleError(error),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [billingApi, notifications, organization.plan, provider.id]);

  const customValidator = ({ value }: { value: unknown }) => {
    if (value == null || isProviderAdmin || !providerPlan) return null;
    const adjustment = Number(value) - organizationSeats;
    if (adjustment <= 0) return null;
    if (providerPlan.purchasedSeats > 0) {
      return { insufficientPermissions: { message: t("contactYourProviderForAdditionalSeats") } };
    }
    if (adjustment <= providerPlan.seatMinimum - providerPlan.assignedSeats) return null;
    return {
      insufficientPermissions: {
        message: `${t("unassignedSeatsAvailable", providerPlan.seatMinimum - providerPlan.assignedSeats)} ${t("contactYourProviderForAdditionalSeats")}`,
      },
    };
  };
  const form = useBitForm<{ assignedSeats: number | null }>({
    mode: "all",
    defaultValues: { assignedSeats: organizationSeats },
  });
  const assignedSeats = useBitField({
    control: form.control,
    name: "assignedSeats",
    validators: [
      Validators.required,
      Validators.min(organization.occupiedSeats ?? 0),
      customValidator,
    ],
  });
  const summary = seatSummary(organizationSeats, assignedSeats.field.value ?? 0, providerPlan);
  const serviceUserWithPurchasedSeats = !isProviderAdmin && (providerPlan?.purchasedSeats ?? 0) > 0;

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger()) || assignedSeats.field.value == null) return;
    setLoading(true);
    try {
      await providerApi.updateProviderOrganization(
        provider.id,
        organization.id,
        new UpdateProviderOrganizationRequest({
          assignedSeats: assignedSeats.field.value,
          name: organization.organizationName,
        }),
      );
      notifications.showSuccess(t("subscriptionUpdated"));
      await ref.close("submitted");
    } catch (error: unknown) {
      notifications.handleError(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        loading={loading}
        title={t("manageSeats")}
        subtitle={organization.organizationName}
        footer={
          <>
            <Button
              formButton
              type="submit"
              buttonType="primary"
              disabled={assignedSeats.control.status === "INVALID"}
            >
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => {
                void ref.close("closed");
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <p>{t("manageSeatsDescription")}</p>
        <FormField
          label={t("assignedSeats")}
          control={assignedSeats.control}
          hint={
            !serviceUserWithPurchasedSeats ? (
              <span className="tw-grid tw-gap-1">
                <span>
                  {summary.unassignedSeats} {t("unassignedSeatsDescription").toLowerCase()}
                </span>
                {summary.additionalSeatsPurchased > 0 && (
                  <span>
                    {summary.additionalSeatsPurchased} {t("purchaseSeatDescription").toLowerCase()}
                  </span>
                )}
                {(providerPlan?.purchasedSeats ?? 0) > 0 &&
                  summary.additionalSeatsPurchased < 0 && (
                    <span>
                      {summary.purchasedSeatsRemoved} {t("purchasedSeatsRemoved").toLowerCase()}
                    </span>
                  )}
              </span>
            ) : undefined
          }
        >
          <Input
            type="number"
            min={organization.occupiedSeats ?? 0}
            {...assignedSeats.field}
            value={assignedSeats.field.value ?? ""}
            onChange={numberInput(assignedSeats.field)}
          />
        </FormField>
      </Dialog>
    </BitForm>
  );
}
