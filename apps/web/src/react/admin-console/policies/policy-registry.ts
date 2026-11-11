import { Observable } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import {
  BasePolicyEditDefinition,
  MultiStepPolicyEditDialogComponent,
  PolicyCategory,
} from "../../../app/admin-console/organizations/policies";

import { ossReactPolicyEditors } from "./editors";
import { AnyReactPolicyEditor, ReactPolicyEditors } from "./policy-editor";

/**
 * How a policy is edited: the React drawer with the React port of its editor component, or (for a
 * definition whose component has no React editor, or that opens another custom dialog) its
 * Angular drawer,
 * `editDialogComponent ?? PolicyEditDrawerComponent`. Both keep the Angular definition, which
 * still holds the drawer's labels, callouts and `enabled()`.
 */
export type PolicyEditor =
  | { kind: "angular"; definition: BasePolicyEditDefinition }
  | { kind: "react"; definition: BasePolicyEditDefinition; editor: AnyReactPolicyEditor };

/**
 * The React editor for a definition, if its component has one and the definition opens the dialog
 * that editor ports: the default drawer, or `MultiStepPolicyEditDialogComponent` for a
 * `multiStep` editor. A definition with any other custom dialog stays Angular.
 */
function reactEditorFor(
  definition: BasePolicyEditDefinition,
  editors: ReactPolicyEditors,
): AnyReactPolicyEditor | undefined {
  const editor = definition.component ? editors.get(definition.component) : undefined;
  if (!editor) {
    return undefined;
  }
  const dialog = definition.editDialogComponent;
  const matches =
    editor.presentation === "multiStep"
      ? dialog === MultiStepPolicyEditDialogComponent
      : dialog == null;
  return matches ? editor : undefined;
}

/**
 * React counterpart of `BasePolicyEditDefinition`: how a policy is listed on the Policies page
 * and which editor it opens.
 */
export type PolicyDefinition = {
  type: PolicyType;
  /** i18n key for the title, and its VFO1 variant (falls back to `name`). */
  name: string;
  nameVfo1?: string;
  /** i18n key for the description, and its VFO1 variant (falls back to `description`). */
  description: string;
  descriptionVfo1?: string;
  category: PolicyCategory;
  /** Sort order within the category; lower first. Registration order breaks ties. */
  priority: number;
  /** Whether to list the policy for this organization (plan features, feature flags). */
  display$: (organization: Organization, configService: ConfigService) => Observable<boolean>;
  /** Whether to show the saved policy as on. */
  enabled: (policy: PolicyResponse | PolicyStatusResponse) => boolean;
  editor: PolicyEditor;
};

export type PolicySection = {
  category: PolicyCategory;
  labelKey: string;
  policies: readonly PolicyDefinition[];
};

/** Mirrors `PolicyListService`'s section order and labels. */
const SECTION_DEFS: readonly { category: PolicyCategory; labelKey: string }[] = [
  { category: PolicyCategory.DataControl, labelKey: "dataControls" },
  { category: PolicyCategory.Authentication, labelKey: "authentication" },
  { category: PolicyCategory.VaultManagement, labelKey: "vaultManagement" },
];

export type PolicyRegistry = {
  /** Every registered policy, sorted by priority (registration order breaks ties). */
  policies: readonly PolicyDefinition[];
  /** Policies grouped by category; a section with no policies has an empty list. */
  sections: readonly PolicySection[];
  byType: ReadonlyMap<PolicyType, PolicyDefinition>;
};

/**
 * Adapts an Angular definition. Methods are bound so overrides that read `this` (for example
 * `display$` reading the definition's own fields) keep working.
 */
export function fromAngularDefinition(
  definition: BasePolicyEditDefinition,
  editors: ReactPolicyEditors = ossReactPolicyEditors,
): PolicyDefinition {
  const reactEditor = reactEditorFor(definition, editors);
  return {
    type: definition.type,
    name: definition.name,
    nameVfo1: definition.nameVfo1,
    description: definition.description,
    descriptionVfo1: definition.descriptionVfo1,
    category: definition.category,
    priority: definition.priority,
    display$: definition.display$.bind(definition),
    enabled: definition.enabled.bind(definition),
    editor: reactEditor
      ? { kind: "react", definition, editor: reactEditor }
      : { kind: "angular", definition },
  };
}

/** Builds the registry the way `PolicyListService` builds its sections. */
export function createPolicyRegistry(definitions: readonly PolicyDefinition[]): PolicyRegistry {
  const sorted = [...definitions].sort((a, b) =>
    a.priority !== b.priority
      ? a.priority - b.priority
      : definitions.indexOf(a) - definitions.indexOf(b),
  );
  const byType = new Map<PolicyType, PolicyDefinition>();
  // `Object.fromEntries` in `PoliciesComponent`: a later registration of the same type wins.
  for (const policy of sorted) {
    byType.set(policy.type, policy);
  }
  return {
    policies: Object.freeze(sorted),
    sections: SECTION_DEFS.map((def) => ({
      ...def,
      policies: sorted.filter((p) => p.category === def.category),
    })),
    byType,
  };
}

/**
 * The registry for the `POLICY_EDIT_REGISTER` value the app provides: `ossPolicyEditRegister`
 * in the OSS build, and bit-web's `ossPolicyEditRegister.concat([...])` override in the
 * licensed build. Reading the token keeps bit-web's registration order without a second list.
 */
export function policyRegistryFromRegister(
  register: readonly BasePolicyEditDefinition[],
  editors: ReactPolicyEditors = ossReactPolicyEditors,
): PolicyRegistry {
  return createPolicyRegistry(register.map((d) => fromAngularDefinition(d, editors)));
}

/** [legacy, VFO1] title keys for the list (`policyTitleKeys`). */
export function policyTitleKeys(policy: PolicyDefinition): [string, string] {
  return [policy.name, policy.nameVfo1 ?? policy.name];
}

/** [legacy, VFO1] description keys for the list (`policyDescriptionKeys`). */
export function policyDescriptionKeys(policy: PolicyDefinition): [string, string] {
  return [policy.description, policy.descriptionVfo1 ?? policy.description];
}
