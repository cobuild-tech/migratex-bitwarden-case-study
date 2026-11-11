import { ComponentType } from "react";
import { Constructor } from "type-fest";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { SavePolicyRequest } from "@bitwarden/common/admin-console/models/request/save-policy.request";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { OrgKey } from "@bitwarden/common/types/key";
import { ControlState } from "@bitwarden/react-components";
import { ServiceLocator } from "@bitwarden/react-core";
import { SafeInjectionToken } from "@bitwarden/ui-common";

import {
  BasePolicyEditComponent,
  BasePolicyEditDefinition,
} from "../../../app/admin-console/organizations/policies";

/**
 * The drawer's form: the `enabled` control and the optional `data` group of
 * `BasePolicyEditComponent`. Editors without a `data` group use `null`.
 */
export type PolicyEditorValues<TData = unknown> = {
  enabled: boolean;
  data: TData;
};

/** What every editor's fields receive from the drawer. */
export type PolicyEditorFieldsProps = {
  policy: BasePolicyEditDefinition;
  policyResponse: PolicyStatusResponse;
  organization: Organization;
};

/** Context for the pure parts of an editor (`invalid`, `buildRequest`). */
export type PolicyEditorContext = {
  t: (key: string, p1?: string | number, p2?: string | number, p3?: string | number) => string;
  organization: Organization;
  /** Resolves services for `buildRequest` and step side effects (`inject` in Angular). */
  services: ServiceLocator;
};

/** What `buildRequest` receives: the context plus the organization key the drawer resolved. */
export type PolicyRequestContext = PolicyEditorContext & { orgKey: OrgKey };

/** `PolicyStepResult`: `{ closeDialog: true }` ends the workflow early. */
export type PolicyStepResult = { closeDialog?: boolean } | undefined | void;

/** What a step's side effect receives. */
export type PolicyStepContext<TData = unknown> = PolicyEditorContext & {
  policy: BasePolicyEditDefinition;
  values: PolicyEditorValues<TData>;
  /**
   * `BasePolicyEditComponent.savePolicy`: assert the org keys, build the request and put the
   * policy. The default single step runs only this.
   */
  savePolicy: () => Promise<void>;
  navigate: (
    commands: string[],
    options?: { queryParams?: Record<string, string> },
  ) => Promise<boolean | void>;
};

/** What a step's title, body and footer components receive. */
export type PolicyStepProps = PolicyEditorFieldsProps & {
  /** Opened as a modal (`MultiStepPolicyEditModalComponent`) rather than a drawer. */
  modal: boolean;
};

/**
 * React counterpart of `PolicyStep` (`policy-edit-dialogs/models.ts`). Angular's step templates
 * become components; `disableSave` is owned by a custom `Footer`, as in Angular, where only the
 * default button reads it.
 */
export type ReactPolicyStep<TData = unknown> = {
  sideEffect?: (ctx: PolicyStepContext<TData>) => Promise<PolicyStepResult>;
  /** Replaces the dialog title (`titleContent`). */
  Title?: ComponentType<PolicyStepProps>;
  /** Rendered after the description and before the editor's `Fields` (`bodyContent`). */
  Body?: ComponentType<PolicyStepProps>;
  /** Replaces the default Save/Next button (`footerContent`). */
  Footer?: ComponentType<PolicyStepProps>;
};

/**
 * React counterpart of a `BasePolicyEditComponent` subclass. The drawer owns a react-hook-form form
 * of `PolicyEditorValues<TData>`; `Fields` binds to it with `useBitField`, and the drawer uses the
 * pure functions for Save's disabled state and the request.
 */
export type ReactPolicyEditor<TData = unknown> = {
  /**
   * `PolicyEditDrawerComponent` (`drawer`, the default) or a single-step
   * `MultiStepPolicyEditDialogComponent` (`multiStep`), which differs in Save's disabled rule,
   * the org-key check and where the description and callouts render.
   */
  presentation?: "drawer" | "multiStep";
  /** `ngOnInit` + `loadData`: the form's values for the saved policy. */
  defaultValues: (policyResponse: PolicyStatusResponse) => PolicyEditorValues<TData>;
  /**
   * `data.getRawValue()`, which the drawer compares with the saved data to enable Save. Leave unset
   * for an editor without a `data` group: the drawer then compares with `undefined`, as Angular does.
   */
  rawData?: (values: PolicyEditorValues<TData>) => unknown;
  /** `data.status === "INVALID"`: whether any enabled `data` control fails its validators. */
  invalid?: (values: PolicyEditorValues<TData>, ctx: PolicyEditorContext) => boolean;
  /**
   * `buildRequest`. Defaults to `{ policy: { enabled, data: rawData ?? null }, metadata: null }`.
   * Throwing shows the error's message in a toast, as the Angular drawer does.
   */
  buildRequest?: (
    values: PolicyEditorValues<TData>,
    ctx: PolicyRequestContext,
  ) => SavePolicyRequest | Promise<SavePolicyRequest>;
  /**
   * `policySteps`, for `presentation: "multiStep"` only. Defaults to one step that saves the
   * policy (`BasePolicyEditComponent.policySteps`).
   */
  steps?: readonly ReactPolicyStep<TData>[];
  Fields: ComponentType<PolicyEditorFieldsProps & { currentStep: number }>;
};

/**
 * An editor of any data shape, for the heterogeneous editor map. `ReactPolicyEditor<unknown>`
 * doesn't fit: `TData` is both read (`defaultValues`) and written (`rawData`, `buildRequest`).
 */
export type AnyReactPolicyEditor = ReactPolicyEditor<any>;

/**
 * React editors keyed by the Angular editor component they replace. A definition opens the React
 * drawer when its `component` is in this map; every other definition keeps its Angular drawer.
 */
export type ReactPolicyEditors = ReadonlyMap<
  Constructor<BasePolicyEditComponent>,
  AnyReactPolicyEditor
>;

/**
 * The React editors the app provides, mirroring `POLICY_EDIT_REGISTER`: the OSS build falls back to
 * `ossReactPolicyEditors`, and bit-web provides `bitReactPolicyEditors` (the OSS map plus its own).
 */
export const REACT_POLICY_EDITORS = new SafeInjectionToken<ReactPolicyEditors>(
  "REACT_POLICY_EDITORS",
);

/** `BasePolicyEditComponent.buildRequest` with the default `buildRequestData`. */
export function defaultPolicyRequest<TData>(
  editor: ReactPolicyEditor<TData>,
  values: PolicyEditorValues<TData>,
): SavePolicyRequest {
  return {
    policy: {
      enabled: values.enabled ?? false,
      data: editor.rawData ? (editor.rawData(values) ?? null) : null,
    },
    metadata: null,
  };
}

/** `FormGroup.patchValue(policyResponse.data)`: only keys the group has are copied. */
export function patchData<TData extends object>(defaults: TData, saved: unknown): TData {
  if (saved == null || typeof saved !== "object") {
    return { ...defaults };
  }
  const next = { ...defaults } as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved as Record<string, unknown>)) {
    if (key in next) {
      next[key] = value;
    }
  }
  return next as TData;
}

/** `PolicyEditDrawerComponent.policyDataHasChanged`. */
export function policyDataHasChanged(oldPolicyData: unknown, newPolicyData: unknown): boolean {
  const oldPolicy = (oldPolicyData ?? {}) as Record<string, unknown>;
  const newPolicy = (newPolicyData ?? {}) as Record<string, unknown>;
  return (
    Object.keys(oldPolicy).length !== Object.keys(newPolicy).length ||
    Object.keys(newPolicy).some((newKey) => {
      const oldValue = oldPolicy[newKey];
      const newValue = newPolicy[newKey];
      if (Array.isArray(oldValue) || Array.isArray(newValue)) {
        // Copies, where Angular sorts in place; the comparison is the same.
        const sorted = (v: unknown) => JSON.stringify([...((v as unknown[]) || [])].sort());
        return sorted(oldValue) !== sorted(newValue);
      }
      return oldValue !== newValue;
    })
  );
}

/** Angular's `NumberValueAccessor`: an empty input is `null`, anything else `parseFloat`. */
export function numberInputValue(value: string): number | null {
  return value === "" ? null : parseFloat(value);
}

/** A control's state while the form control is disabled: no errors, status `DISABLED`. */
export function disabledControl(control: ControlState, disabled: boolean): ControlState {
  return disabled ? { ...control, status: "DISABLED", errors: null } : control;
}
