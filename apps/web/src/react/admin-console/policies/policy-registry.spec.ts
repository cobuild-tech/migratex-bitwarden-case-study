import { of } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { PolicyCategory } from "./policy-category";
import { definePolicy, WebPolicyDefinition } from "./policy-definition";
import { ossPolicyEditRegister } from "./policy-register";
import {
  createPolicyRegistry,
  policyDescriptionKeys,
  policyRegistryFromRegister,
  policyTitleKeys,
  toPolicyDefinition,
} from "./policy-registry";

// The SDK `PolicyType` enum is not loaded under Jest; distinct numbers stand in for it.
const T = {
  RequireSso: 1,
  SendOptions: 2,
  SingleOrg: 3,
} as unknown as Record<string, PolicyType>;

function testPolicy(
  type: PolicyType,
  category: PolicyCategory,
  priority: number,
  name = `policy-${type}`,
): WebPolicyDefinition {
  return definePolicy({
    name,
    description: "desc",
    type,
    category,
    priority,
    display$: (organization) => of(name === organization.name),
  });
}

describe("policy registry", () => {
  // `PolicyListService` ordering: priority ascending within each section, registration order on ties.
  it("lists the OSS register in PolicyListService's section order", () => {
    const registry = policyRegistryFromRegister(ossPolicyEditRegister);

    expect(
      registry.sections.map((s) => [s.category, s.labelKey, s.policies.map((p) => p.name)]),
    ).toEqual([
      [
        PolicyCategory.DataControl,
        "dataControls",
        ["singleOrg", "centralizeDataOwnership", "sendOptions", "manageSendV2", "disableSend"],
      ],
      [
        PolicyCategory.Authentication,
        "authentication",
        [
          "masterPassPolicyTitle",
          "accountRecoveryPolicy",
          "requireSsoPolicyTitle",
          "twoStepLoginPolicyTitle",
          "removeUnlockWithPinPolicyTitle",
        ],
      ],
      [
        PolicyCategory.VaultManagement,
        "vaultManagement",
        [
          "passwordGenerator",
          "uriMatchDetectionPolicy",
          "fillAssistPolicyV2",
          "restrictedItemTypePolicy",
          "desktopAutotypePolicyTitleV2",
          "organizationUserNotificationPolicyTitle",
          "automaticUserConfirmation",
        ],
      ],
    ]);
    expect(registry.policies.map((p) => p.editor.definition)).toEqual(
      [...ossPolicyEditRegister].sort((a, b) =>
        a.priority !== b.priority
          ? a.priority - b.priority
          : ossPolicyEditRegister.indexOf(a) - ossPolicyEditRegister.indexOf(b),
      ),
    );
  });

  it("breaks priority ties by registration order, so appended (bit-web) policies keep theirs", () => {
    const a = testPolicy(T.SingleOrg, PolicyCategory.DataControl, 10);
    const b = testPolicy(T.RequireSso, PolicyCategory.DataControl, 10);
    const c = testPolicy(T.SendOptions, PolicyCategory.DataControl, 5);
    const registry = policyRegistryFromRegister([a, b, c]);
    expect(registry.policies.map((p) => p.type)).toEqual([
      T.SendOptions,
      T.SingleOrg,
      T.RequireSso,
    ]);
  });

  it("includes every section, empty ones too", () => {
    const registry = createPolicyRegistry([]);
    expect(registry.sections.map((s) => s.policies.length)).toEqual([0, 0, 0]);
  });

  it("keeps the definition's display$ and enabled", (done) => {
    const policy = toPolicyDefinition(
      testPolicy(T.SingleOrg, PolicyCategory.DataControl, 1, "Org"),
    );
    expect(policy.enabled({ enabled: true } as PolicyResponse)).toBe(true);
    expect(policy.enabled({ enabled: false } as PolicyResponse)).toBe(false);
    policy.display$({ name: "Org" } as Organization, {} as ConfigService).subscribe((visible) => {
      expect(visible).toBe(true);
      done();
    });
  });

  it("falls back to the legacy keys when no VFO1 key is set", () => {
    const policy = toPolicyDefinition(
      testPolicy(T.SingleOrg, PolicyCategory.DataControl, 1, "name"),
    );
    expect(policyTitleKeys(policy)).toEqual(["name", "name"]);
    expect(policyDescriptionKeys({ ...policy, descriptionVfo1: "next" })).toEqual(["desc", "next"]);
  });
});

describe("React editors", () => {
  it("opens every OSS policy in React (packages b and c)", () => {
    const kinds = Object.fromEntries(
      policyRegistryFromRegister(ossPolicyEditRegister).policies.map((p) => [
        p.name,
        p.editor.kind,
      ]),
    );
    expect(kinds).toEqual({
      twoStepLoginPolicyTitle: "react",
      masterPassPolicyTitle: "react",
      removeUnlockWithPinPolicyTitle: "react",
      accountRecoveryPolicy: "react",
      passwordGenerator: "react",
      singleOrg: "react",
      requireSsoPolicyTitle: "react",
      centralizeDataOwnership: "react",
      disableSend: "react",
      sendOptions: "react",
      manageSendV2: "react",
      restrictedItemTypePolicy: "react",
      desktopAutotypePolicyTitleV2: "react",
      uriMatchDetectionPolicy: "react",
      fillAssistPolicyV2: "react",
      automaticUserConfirmation: "react",
      organizationUserNotificationPolicyTitle: "react",
    });
  });

  it("fails fast when a registered policy has no React editor (there is no Angular fallback)", () => {
    expect(() => policyRegistryFromRegister(ossPolicyEditRegister, new Map())).toThrow(
      "Missing React editor for policy",
    );
  });
});
