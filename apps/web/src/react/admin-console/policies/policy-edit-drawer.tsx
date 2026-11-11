import { useEffect, useMemo, useRef, useState } from "react";
import { filter, firstValueFrom, map, of, switchMap } from "rxjs";

import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { assertNonNullish } from "@bitwarden/common/auth/utils";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { KeyService } from "@bitwarden/key-management";
import {
  Badge,
  BitForm,
  Button,
  Callout,
  Dialog,
  DialogService,
  Link,
  SimpleDialogOptions,
  Spinner,
  ToastService,
  Typography,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useService,
  useServiceLocator,
} from "@bitwarden/react-core";

import {
  BasePolicyEditDefinition,
  PolicyEditDialogResult,
  policyDrawerDescriptionKeys,
  policyDrawerTitleKeys,
  policyTitleKeys,
} from "../../../app/admin-console/organizations/policies";

import {
  defaultPolicyRequest,
  PolicyEditorContext,
  AnyReactPolicyEditor,
  PolicyEditorValues,
  policyDataHasChanged,
  ReactPolicyStep,
  PolicyStepProps,
} from "./policy-editor";

export type PolicyEditDrawerData = {
  policy: BasePolicyEditDefinition;
  organization: Organization;
  editor: AnyReactPolicyEditor;
  /**
   * `MultiStepPolicyEditModalComponent`: a `multiStep` editor opened as a modal rather than a
   * drawer, with no on/off badge and a Cancel button next to the default Save/Next button.
   */
  modal?: boolean;
};

/** `BasePolicyEditComponent.policySteps`: one step that saves the policy. */
const DEFAULT_STEPS: readonly ReactPolicyStep[] = [{ sideEffect: (ctx) => ctx.savePolicy() }];

const DISCARD_DIALOG_OPTIONS: SimpleDialogOptions = {
  title: { key: "discardEditsTitle" },
  content: { key: "discardEditsConfirmation" },
  type: "danger",
  hideIcon: true,
  acceptButtonText: { key: "discardEdits" },
  cancelButtonText: { key: "backToEditing" },
};

type ClosePredicate = (result?: PolicyEditDialogResult) => Promise<boolean>;

/** `dialogRef.closePredicate`, set outside render (the ref is the dialog's, not React state). */
function setClosePredicate(
  ref: { closePredicate?: ClosePredicate },
  predicate: ClosePredicate | undefined,
) {
  ref.closePredicate = predicate;
}

/** `PolicyEditDialogComponent.load`: a policy that was never saved is an empty, disabled one. */
async function loadPolicy(
  api: PolicyApiServiceAbstraction,
  organizationId: string,
  policy: BasePolicyEditDefinition,
): Promise<PolicyStatusResponse> {
  try {
    return await api.getPolicy(organizationId, policy.type);
  } catch (e) {
    if ((e as { statusCode?: number })?.statusCode === 404) {
      return new PolicyResponse({ Enabled: false });
    }
    throw e;
  }
}

/**
 * React port of `PolicyEditDrawerComponent` and, for `presentation: "multiStep"` editors, of
 * `MultiStepPolicyEditDialogComponent` (or `MultiStepPolicyEditModalComponent` with `modal`). The policy's fields come from its
 * `ReactPolicyEditor`; loading, Save, the toast and the discard-edits guard live here.
 */
export function PolicyEditDrawer() {
  const { t } = useI18n();
  const { policy, organization, editor, modal = false } = useDialogData<PolicyEditDrawerData>();
  const policyApi = useService(PolicyApiServiceAbstraction);
  const config = useService(ConfigService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const [policyResponse, setPolicyResponse] = useState<PolicyStatusResponse | null>(null);
  const multiStep = editor.presentation === "multiStep";

  useEffect(() => {
    let current = true;
    // A load error other than 404 leaves the spinner up, as the Angular drawer does.
    void loadPolicy(policyApi, organization.id, policy).then((response) => {
      if (current) {
        setPolicyResponse(response);
      }
    });
    return () => {
      current = false;
    };
  }, [policyApi, organization.id, policy]);

  const [legacyTitle, vfo1Title] = policyDrawerTitleKeys(policy);
  const title = t(vfo1 ? vfo1Title : legacyTitle);

  if (policyResponse == null) {
    return (
      <Dialog
        title={title}
        loading
        // The drawer shows "off" while loading; the multi-step dialog shows no badge.
        headerEnd={multiStep ? undefined : <Badge variant="secondary">{t("off")}</Badge>}
        footer={
          // The multi-step dialog has no steps until its editor is created: `currentStep (0) ===
          // policySteps().length - 1` is false, so its button reads "next".
          <>
            <Button type="button" buttonType="primary" disabled>
              {t(multiStep ? "next" : "save")}
            </Button>
            {modal && <CancelButton />}
          </>
        }
      >
        {multiStep ? <PolicyDescription policy={policy} vfo1={vfo1} /> : <Spinner />}
      </Dialog>
    );
  }

  return (
    <PolicyEditForm
      title={title}
      policy={policy}
      organization={organization}
      editor={editor}
      policyResponse={policyResponse}
      vfo1={vfo1}
      modal={modal}
    />
  );
}

/** The modal's Cancel button; closing goes through the discard-edits predicate. */
function CancelButton() {
  const { t } = useI18n();
  const ref = useDialogRef();
  return (
    <Button
      type="button"
      buttonType="secondary"
      onClick={() => {
        void ref.close();
      }}
    >
      {t("cancel")}
    </Button>
  );
}

function PolicyDescription({ policy, vfo1 }: { policy: BasePolicyEditDefinition; vfo1: boolean }) {
  const { t } = useI18n();
  if (!policy.showDescription) {
    return null;
  }
  const [legacy, next] = policyDrawerDescriptionKeys(policy);
  return (
    <Typography as="p" variant="body1">
      {t(vfo1 ? next : legacy)}
    </Typography>
  );
}

/** The prerequisite and warning callouts `PolicyEditDrawerComponent` renders above the fields. */
function PolicyCallouts({ policy, vfo1 }: { policy: BasePolicyEditDefinition; vfo1: boolean }) {
  const { t } = useI18n();
  const prerequisite = policy.prerequisiteKey
    ? t(vfo1 ? (policy.prerequisiteKeyVfo1 ?? policy.prerequisiteKey) : policy.prerequisiteKey)
    : null;
  const warning =
    policy.warningKey && !(policy.hideWarningVfo1 && vfo1)
      ? t(vfo1 ? (policy.warningKeyVfo1 ?? policy.warningKey) : policy.warningKey)
      : null;
  return (
    <>
      {prerequisite != null && (
        <Callout type="info" title={t("prerequisite")}>
          {prerequisite}
          {policy.prerequisiteLinkHref && policy.prerequisiteLinkTextKey && (
            <>
              {" "}
              <Link href={policy.prerequisiteLinkHref} target="_blank" rel="noreferrer">
                {t(policy.prerequisiteLinkTextKey)}
              </Link>
            </>
          )}
        </Callout>
      )}
      {warning != null && <Callout type="warning">{warning}</Callout>}
    </>
  );
}

type PolicyEditFormProps = {
  title: string;
  policy: BasePolicyEditDefinition;
  organization: Organization;
  editor: AnyReactPolicyEditor;
  policyResponse: PolicyStatusResponse;
  vfo1: boolean;
  modal: boolean;
};

function PolicyEditForm({
  title,
  policy,
  organization,
  editor,
  policyResponse,
  vfo1,
  modal,
}: PolicyEditFormProps) {
  const { t } = useI18n();
  const ref = useDialogRef<PolicyEditDialogResult>();
  const accounts = useService(AccountService);
  const auth = useService(AuthService);
  const policyApi = useService(PolicyApiServiceAbstraction);
  const keyService = useService(KeyService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const services = useServiceLocator();
  const navigate = useNavigate();
  const multiStep = editor.presentation === "multiStep";
  const ctx = useMemo<PolicyEditorContext>(
    () => ({ t, organization, services }),
    [t, organization, services],
  );
  const steps = multiStep ? (editor.steps ?? DEFAULT_STEPS) : DEFAULT_STEPS;
  const [currentStep, setCurrentStep] = useState(0);
  const step = steps[currentStep];
  const isLastStep = currentStep === steps.length - 1;

  const [defaultValues] = useState(() => editor.defaultValues(policyResponse));
  const form = useBitForm<PolicyEditorValues<unknown>>({ mode: "all", defaultValues });
  const values = form.watch();

  // Angular's `dirty`: set by the user's own edits, not by programmatic `setValue` (`patchValue`).
  const dirty = useRef(false);
  useEffect(() => {
    const subscription = form.watch((_value, { type }) => {
      if (type === "change") {
        dirty.current = true;
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);

  // `setupDiscardGuard`: the discard prompt on close and on unload, disarmed on lock or logout.
  const armed = useRef(true);
  useEffect(() => {
    setClosePredicate(ref, async (result) => {
      if (result || !dirty.current) {
        return true;
      }
      return dialogs.openSimpleDialog(DISCARD_DIALOG_OPTIONS);
    });
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (armed.current && dirty.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    // eslint-disable-next-line no-restricted-syntax -- owned by this effect; torn down below.
    const subscription = accounts.activeAccount$
      .pipe(
        switchMap((account) =>
          account?.id == null
            ? of(null)
            : auth
                .authStatusFor$(account.id)
                .pipe(filter((status) => status !== AuthenticationStatus.Unlocked)),
        ),
      )
      .subscribe(() => {
        armed.current = false;
        setClosePredicate(ref, undefined);
      });
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      subscription.unsubscribe();
    };
  }, [accounts, auth, dialogs, ref]);

  const invalid = editor.invalid?.(values, ctx) ?? false;
  const saveDisabled = multiStep
    ? invalid
    : (values.enabled === policyResponse.enabled &&
        !policyDataHasChanged(policyResponse.data, editor.rawData?.(values))) ||
      invalid ||
      !policyResponse.canToggleState;

  const orgKey = async () => {
    if (multiStep) {
      // `BasePolicyEditComponent.savePolicy`.
      const orgKeys = await firstValueFrom(
        accounts.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => keyService.orgKeys$(userId)),
        ),
      );
      assertNonNullish(orgKeys, "Org keys not provided");
      const key = orgKeys[organization.id as OrganizationId];
      assertNonNullish(key, "No encryption key for this organization.");
      return key;
    }
    // `PolicyEditDrawerComponent.submitPolicy` waits for the org keys to load.
    const key = await firstValueFrom(
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => keyService.orgKeys$(userId)),
        filter((orgKeys) => orgKeys != null),
        map((orgKeys) => orgKeys[organization.id as OrganizationId] ?? null),
      ),
    );
    if (key == null) {
      throw new Error("No encryption key for this organization.");
    }
    return key;
  };

  /** `submitPolicy` / `savePolicy`: the org key, the editor's request, then `putPolicy`. */
  const savePolicy = async () => {
    const key = await orgKey();
    const current = form.getValues();
    const request = editor.buildRequest
      ? await editor.buildRequest(current, { ...ctx, orgKey: key })
      : defaultPolicyRequest(editor, current);
    await policyApi.putPolicy(organization.id, policy.type, request);
  };

  const showEditedToast = () => {
    const [legacy, next] = policyTitleKeys(policy);
    toast.showToast({
      variant: "success",
      message: t("editedPolicyId", t(vfo1 ? next : legacy)),
    });
  };

  const submit = async () => {
    try {
      if (!multiStep) {
        await savePolicy();
        showEditedToast();
        await ref.close("saved");
        return;
      }

      // `MultiStepPolicyEditDialogComponent.submit`.
      const result = step?.sideEffect
        ? await step.sideEffect({
            ...ctx,
            policy,
            values: form.getValues(),
            savePolicy,
            navigate: (commands, options) => navigate(commands, options),
          })
        : undefined;
      if (isLastStep || (typeof result === "object" && result?.closeDialog)) {
        showEditedToast();
        await ref.close("saved");
        return;
      }
      // The saved values are the discard guard's new baseline (`markAsPristine`).
      setCurrentStep((value) => value + 1);
      dirty.current = false;
    } catch (error) {
      toast.showToast({ variant: "error", message: (error as Error)?.message });
    }
  };

  const policyEnabled = policy.enabled(policyResponse);
  const { Fields } = editor;
  const stepProps: PolicyStepProps = { policy, policyResponse, organization, modal };
  const StepTitle = multiStep ? step?.Title : undefined;
  const StepBody = multiStep ? step?.Body : undefined;
  const StepFooter = multiStep ? step?.Footer : undefined;

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={StepTitle ? undefined : title}
        titleContent={StepTitle ? <StepTitle {...stepProps} /> : undefined}
        headerEnd={
          // The modal presentation has no badge.
          modal ? undefined : (
            <Badge variant={policyEnabled ? "success" : "secondary"}>
              {t(policyEnabled ? "on" : "off")}
            </Badge>
          )
        }
        footer={
          StepFooter ? (
            <StepFooter {...stepProps} />
          ) : (
            <>
              <Button formButton type="submit" buttonType="primary" disabled={saveDisabled}>
                {t(!multiStep || isLastStep ? "save" : "next")}
              </Button>
              {modal && <CancelButton />}
            </>
          )
        }
      >
        {!multiStep && <PolicyCallouts policy={policy} vfo1={vfo1} />}
        <PolicyDescription policy={policy} vfo1={vfo1} />
        {StepBody && <StepBody {...stepProps} />}
        <Fields
          policy={policy}
          policyResponse={policyResponse}
          organization={organization}
          currentStep={currentStep}
        />
      </Dialog>
    </BitForm>
  );
}
