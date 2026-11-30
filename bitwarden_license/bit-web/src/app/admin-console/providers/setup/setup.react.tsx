import { ChangeEvent, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderSetupRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-setup.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ProviderKey } from "@bitwarden/common/types/key";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Button,
  FormField,
  Input,
  SubmitForm,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";
import {
  BillingAddressFields,
  emptyBillingAddress,
  EnterBillingAddress,
  getBillingAddressFromFields,
} from "@bitwarden/web-vault/react/billing/enter-billing-address";
import {
  emptyPaymentMethod,
  EnterPaymentMethod,
  EnterPaymentMethodHandle,
  PaymentMethodFields,
} from "@bitwarden/web-vault/react/billing/enter-payment-method";

/** React port of the authenticated `providers/setup` provider-creation page. */
export function ProviderSetupPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const api = useService(ProviderApiServiceAbstraction);
  const account = useService(AccountService);
  const i18n = useService(I18nService);
  const legacyKeys = useService(LegacyCompatKeyService);
  const sync = useService(SyncService);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);

  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [billingAddress, setBillingAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const [touchAll, setTouchAll] = useState(0);
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);

  const nameControl = useControlState({
    value: name,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const emailControl = useControlState({
    value: billingEmail,
    validators: [Validators.required, Validators.email],
    touchAllVersion: touchAll,
  });

  const providerId = initialQuery.providerId;
  const token = initialQuery.token;
  const queryValid = providerId != null && initialQuery.email != null && token != null;

  useEffect(() => {
    document.body.classList.remove("layout_frontend");
    let mounted = true;

    const load = async () => {
      if (!queryValid) {
        toast.showToast({
          variant: "error",
          title: "",
          message: t("emergencyInviteAcceptFailed"),
          timeout: 10000,
        });
        await navigate("/");
        return;
      }

      try {
        const provider = await api.getProvider(providerId);
        if (provider.name != null) {
          await navigate(`/providers/${provider.id}`, { replaceUrl: true });
          return;
        }
        if (mounted) setLoading(false);
      } catch (error) {
        validation.showError(error);
        await navigate("/");
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [api, navigate, providerId, queryValid, t, toast, validation]);

  const submit = async () => {
    setTouchAll((version) => version + 1);
    const addressValid = billingAddress.country !== "" && billingAddress.postalCode !== "";
    const paymentValid = paymentRef.current?.validate() ?? true;
    if (
      name === "" ||
      billingEmail === "" ||
      emailControl.state.status === "INVALID" ||
      !addressValid ||
      !paymentValid ||
      !queryValid
    ) {
      return;
    }

    try {
      const userId = await firstValueFrom(getUserId(account.activeAccount$));
      const [{ encryptedString: key }] = await legacyKeys.makeOrgKey<ProviderKey>(userId);
      const tokenizedPaymentMethod = await paymentRef.current!.tokenize();
      if (!tokenizedPaymentMethod) return;

      const provider = await api.postProviderSetup(
        providerId,
        new ProviderSetupRequest({
          name,
          billingEmail,
          token,
          key: key!,
          paymentMethod: tokenizedPaymentMethod,
          billingAddress: getBillingAddressFromFields(billingAddress),
        }),
      );

      toast.showToast({ variant: "success", title: "", message: t("providerSetup") });
      await sync.fullSync(true);
      await navigate(`/providers/${provider.id}`);
    } catch (error: unknown) {
      if (
        error !== null &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
      ) {
        error.message = i18n.translate(error.message) || error.message;
      }
      validation.showError(error);
    }
  };

  if (loading) {
    return (
      <>
        <i
          className="bwi bwi-spinner bwi-spin tw-text-muted"
          title={t("loading")}
          aria-hidden="true"
        />
        <span className="tw-sr-only">{t("loading")}</span>
      </>
    );
  }

  return (
    <div className="tw-max-w-4xl tw-mx-auto">
      <div className="tw-mt-5">
        <h1>{t("setupProvider")}</h1>
      </div>
      <p>{t("setupProviderDesc")}</p>
      <SubmitForm onSubmit={submit}>
        <h2 className="tw-mt-5">{t("billingInformation")}</h2>
        <div className="tw-grid tw-grid-flow-col tw-grid-cols-12 tw-gap-4">
          <div className="tw-col-span-6">
            <FormField label={t("providerName")} control={nameControl.state}>
              <Input
                type="text"
                value={name}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setName(event.currentTarget.value)
                }
                onBlur={nameControl.markAsTouched}
              />
            </FormField>
          </div>
          <div className="tw-col-span-6">
            <FormField
              label={t("billingEmail")}
              hint={t("providerBillingEmailHint")}
              control={emailControl.state}
            >
              <Input
                type="email"
                value={billingEmail}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setBillingEmail(event.currentTarget.value)
                }
                onBlur={emailControl.markAsTouched}
              />
            </FormField>
          </div>
        </div>
        <h2 className="tw-mt-5">{t("paymentMethod")}</h2>
        <EnterPaymentMethod ref={paymentRef} value={paymentMethod} onChange={setPaymentMethod} />
        <EnterBillingAddress
          value={billingAddress}
          onChange={setBillingAddress}
          scenario={{ type: "checkout", supportsTaxId: true }}
        />
        <Button className="tw-mt-8" buttonType="primary" type="submit" formButton>
          {t("submit")}
        </Button>
      </SubmitForm>
    </div>
  );
}
