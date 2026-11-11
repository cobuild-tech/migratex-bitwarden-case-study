import { Router } from "@angular/router";
import { ChangeEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  InputPasswordComponent,
  InputPasswordFlow,
  PasswordInputResult,
  RegistrationFinishService,
} from "@bitwarden/auth/angular";
import { LoginStrategyServiceAbstraction, PasswordLoginCredentials } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationBillingServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-billing.service";
import { InitiationPath, PlanType, ProductType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Button,
  FormField,
  Input,
  ToastService,
  useControlState,
} from "@bitwarden/react-components";
import {
  RouteParams,
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { UserId } from "@bitwarden/user-core";

import { RouterService } from "../../app/core/router.service";
import { AngularComponentHost } from "../angular-component-host";

import { plansValidators } from "./organization-plans-logic";
import { OrganizationCreatedEvent, TrialBillingStep } from "./trial-billing-step";
import {
  applyTrialQueryParams,
  INITIAL_TRIAL_PARAMS,
  initialStepperState,
  isSecretsManagerFree,
  noPaymentInitiationPath,
  planInfoLabelKey,
  selectStep,
  showBillingStep as shouldShowBillingStep,
  skipsPayment,
  StepperState,
  titleCase,
  trialFor,
  trialPlanType,
  TrialParams,
} from "./trial-initiation-logic";
import { VerticalStepDefinition, VerticalStepper } from "./vertical-stepper";

const PRIMARY_BUTTON_TEXT = { key: "createAccount" };

/**
 * `#/trial-initiation` and `#/secrets-manager-trial-initiation`: React port of
 * `CompleteTrialInitiationComponent`. Without a trial stepper it only finishes registration and
 * goes to login; with it, the four (or three) steps create the account, name the organization,
 * optionally take payment through {@link TrialBillingStep}, and confirm.
 */
export function CompleteTrialInitiationPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const query = useQueryParams();
  const toast = useService(ToastService);
  const router = useService(Router);
  const routerService = useService(RouterService);
  const registrationFinish = useService(RegistrationFinishService);
  const validation = useService(ValidationService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const organizationBilling = useService(OrganizationBillingServiceAbstraction);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );

  // `ngOnInit` runs before the first render, so the first query emission is applied up front.
  const [params, setParams] = useState<TrialParams>(() =>
    applyTrialQueryParams(INITIAL_TRIAL_PARAMS, query),
  );
  const lastQuery = useRef<RouteParams | null>(null);
  useEffect(() => {
    // Each `queryParams` emission; the ref keeps StrictMode from repeating the toast.
    if (lastQuery.current === query) {
      return;
    }
    const first = lastQuery.current == null;
    lastQuery.current = query;
    if (!first) {
      setParams((previous) => applyTrialQueryParams(previous, query));
    }
    if (query.fromEmail && query.fromEmail === "true") {
      toast.showToast({ title: "", message: t("emailVerifiedV2"), variant: "success" });
    }
    // `setupFamilySponsorship`; see the PM-44167 note on the Angular component: this only sets
    // an in-memory previous URL that nothing uses as a post-login redirect.
    if (query.sponsorshipToken != null) {
      const route = router.createUrlTree(["setup/families-for-enterprise"], {
        queryParams: { plan: query.sponsorshipToken },
      });
      routerService.setPreviousUrl(route.toString());
    }
  }, [query, router, routerService, t, toast]);

  const [name, setName] = useState("");
  const nameControl = useControlState({ value: name, validators: plansValidators.name });
  const nameInvalid = nameControl.state.status === "INVALID";

  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [orgInfoSubLabel, setOrgInfoSubLabel] = useState("");
  const [billingSubLabel, setBillingSubLabel] = useState("");
  const [orgId, setOrgId] = useState("");

  const billingStep = shouldShowBillingStep(params);
  const editable = billingStep ? [false, true, true, true] : [false, true, true];
  const [stepper, setStepper] = useState<StepperState>(() => initialStepperState(editable.length));
  // Handlers call `next()` after awaits; the ref holds the live stepper and name for them.
  const live = useRef({ stepper, name });
  useEffect(() => {
    live.current = { stepper, name };
  });

  const planInfoLabel = () => {
    const key = planInfoLabelKey(params.productTier);
    return key ? t(key) : "";
  };

  /** `stepper.selectedIndex = index` plus `verticalStepChange`. */
  const goTo = (index: number) => {
    const result = selectStep(live.current.stepper, index, editable);
    live.current.stepper = result.state;
    setStepper(result.state);
    const change = result.change;
    if (!change) {
      return;
    }
    if (change.selectedIndex === 1 && live.current.name === "") {
      setOrgInfoSubLabel(planInfoLabel());
    } else if (change.previouslySelectedIndex === 1) {
      setOrgInfoSubLabel(live.current.name);
    }
  };
  const next = () => goTo(Math.min(live.current.stepper.selectedIndex + 1, editable.length - 1));
  const previous = () => goTo(Math.max(live.current.stepper.selectedIndex - 1, 0));

  const finishRegistration = (passwordInputResult: PasswordInputResult) => {
    setSubmitting(true);
    return registrationFinish
      .finishRegistration(
        params.email,
        passwordInputResult,
        params.emailVerificationToken,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        params.salesAssistedToken,
      )
      .catch((e: unknown): null => {
        validation.showError(e);
        setSubmitting(false);
        return null;
      });
  };

  /**
   * `handlePasswordSubmit`. Parity: as in Angular, a failed registration (already shown as an
   * error) does not stop the login redirect or the login attempt.
   */
  const handlePasswordSubmit = async (passwordInputResult: PasswordInputResult) => {
    if (!params.useTrialStepper) {
      await finishRegistration(passwordInputResult);
      setSubmitting(false);
      await navigate(["/login"], { queryParams: { email: params.email } });
      return;
    }
    await finishRegistration(passwordInputResult);
    await loginStrategy.logIn(
      new PasswordLoginCredentials(params.email, passwordInputResult.newPassword),
    );
    setSubmitting(false);
    next();
  };
  const submitRef = useRef(handlePasswordSubmit);
  useEffect(() => {
    submitRef.current = handlePasswordSubmit;
  });
  const passwordInputs = useMemo(
    () => ({
      flow: InputPasswordFlow.SetInitialPasswordAccountRegistration,
      email: params.email,
      loading: submitting,
      primaryButtonText: PRIMARY_BUTTON_TEXT,
    }),
    [params.email, submitting],
  );
  const passwordOutputs = useMemo(
    () => ({
      onPasswordFormSubmit: (result: PasswordInputResult): void => void submitRef.current(result),
    }),
    [],
  );

  /** `createOrganizationOnTrial`: a trial without a payment method. */
  const createOrganizationOnTrial = async (activeUserId: UserId) => {
    setLoading(true);
    const plan =
      params.product === ProductType.SecretsManager
        ? {
            type: trialPlanType(params.productTier),
            passwordManagerSeats: 1,
            subscribeToSecretsManager: true,
            isFromSecretsManagerTrial: true,
            secretsManagerSeats: 1,
          }
        : { type: trialPlanType(params.productTier), passwordManagerSeats: 1 };
    const response = await organizationBilling.purchaseSubscriptionNoPaymentMethod(
      {
        organization: {
          name,
          billingEmail: params.billingEmail,
          initiationPath: noPaymentInitiationPath(params),
        },
        plan,
      },
      activeUserId,
      params.trialLength,
    );
    setOrgId(response?.id);
    setBillingSubLabel(response.name.toString());
    setLoading(false);
    next();
  };

  /** `conditionallyCreateOrganization`: only Secrets Manager Free is created here. */
  const conditionallyCreateOrganization = async (activeUserId: UserId) => {
    if (!isSecretsManagerFree(params)) {
      next();
      return;
    }
    const response = await organizationBilling.startFree(
      {
        organization: {
          name,
          billingEmail: params.billingEmail,
          // Parity: Angular records the Password Manager path for the Secrets Manager free org.
          initiationPath: InitiationPath.PasswordManagerTrialFromMarketingWebsite,
        },
        plan: {
          type: PlanType.Free,
          subscribeToSecretsManager: true,
          isFromSecretsManagerTrial: true,
        },
      },
      activeUserId,
    );
    setOrgId(response.id);
    next();
  };

  const orgNameEntrySubmit = async () => {
    const activeUserId = await firstValueFrom(getUserId(accounts.activeAccount$));
    if (skipsPayment(params)) {
      await createOrganizationOnTrial(activeUserId);
    } else {
      await conditionallyCreateOrganization(activeUserId);
    }
  };

  const createdOrganization = (event: OrganizationCreatedEvent) => {
    setOrgId(event.organizationId);
    setBillingSubLabel(event.planDescription);
    next();
  };

  const passwordForm = (
    <AngularComponentHost
      component={InputPasswordComponent}
      inputs={passwordInputs}
      outputs={passwordOutputs}
    />
  );

  if (!params.useTrialStepper) {
    return <div>{passwordForm}</div>;
  }

  const steps: VerticalStepDefinition[] = [
    { label: "Create Account", subLabel: params.email, editable: false, content: passwordForm },
    {
      label: "Organization Information",
      subLabel: orgInfoSubLabel,
      content: (
        <>
          {/* `app-org-info [nameOnly]`: a form without a submit handler. */}
          <form onSubmit={(event) => event.preventDefault()}>
            <FormField
              label={t(vfo1 ? "vaultName" : "organizationName")}
              control={nameControl.state}
            >
              <Input
                type="text"
                value={name}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  setName(event.currentTarget.value);
                  // `name.valueChanges` → `markAsTouched()`
                  nameControl.markAsTouched();
                }}
              />
            </FormField>
          </form>
          <Button
            type="button"
            buttonType="primary"
            disabled={nameInvalid}
            loading={loading}
            onClick={(): void => void orgNameEntrySubmit()}
          >
            {t(skipsPayment(params) ? "startTrial" : "next")}
          </Button>
        </>
      ),
    },
  ];
  if (billingStep) {
    steps.push({
      label: "Billing",
      subLabel: billingSubLabel,
      content: (
        <TrialBillingStep
          trial={trialFor(params, name)}
          onSteppedBack={previous}
          onOrganizationCreated={createdOrganization}
        />
      ),
    });
  }
  steps.push({
    label: "Confirmation Details",
    applyBorder: false,
    content: (
      <>
        <TrialConfirmationDetails
          email={params.email}
          orgLabel={params.orgLabel}
          product={params.product}
          trialLength={params.trialLength}
        />
        <div className="tw-mb-3 tw-flex">
          <RouterLinkButton
            to={
              params.product === ProductType.SecretsManager
                ? `/sm/${orgId}`
                : `/organizations/${orgId}/vault`
            }
            buttonType="primary"
          >
            {titleCase(t("getStarted"))}
          </RouterLinkButton>
          <RouterLinkButton
            to={`/organizations/${orgId}/members`}
            buttonType="secondary"
            className="tw-ml-3 tw-inline-flex tw-items-center tw-px-3"
          >
            {t("inviteUsers")}
          </RouterLinkButton>
        </div>
      </>
    ),
  });

  return (
    <div>
      <VerticalStepper steps={steps} state={stepper} onSelectStep={goTo} />
    </div>
  );
}

/** An `a[bitButton][routerLink]` under hash routing. */
function RouterLinkButton({
  to,
  buttonType,
  className,
  children,
}: {
  to: string;
  buttonType: "primary" | "secondary";
  className?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <Button
      as="a"
      buttonType={buttonType}
      className={className}
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to);
      }}
    >
      {children}
    </Button>
  );
}

/** React port of `ConfirmationDetailsComponent` (`app-trial-confirmation-details`). */
export function TrialConfirmationDetails({
  email,
  orgLabel,
  product = ProductType.PasswordManager,
  trialLength,
}: {
  email: string;
  orgLabel: string;
  product?: ProductType;
  trialLength: number;
}) {
  const { t } = useI18n();
  return (
    <div className="tw-pb-6 tw-pl-6">
      {product === ProductType.PasswordManager && (
        <p className="tw-text-xl">{t("trialThankYou", orgLabel)}</p>
      )}
      {product === ProductType.SecretsManager && (
        <p className="tw-text-xl">{t("smFreeTrialThankYou")}</p>
      )}
      <ul className="tw-list-disc">
        <li>
          <p>
            {t("trialConfirmationEmail")} <span className="tw-font-medium">{email}</span>.
          </p>
        </li>
        {trialLength > 0 && (
          <li data-testid="trial-paid-info">
            <p>{t("trialPaidInfoMessageSpecificTrialLength", orgLabel, trialLength)}</p>
          </li>
        )}
      </ul>
    </div>
  );
}
