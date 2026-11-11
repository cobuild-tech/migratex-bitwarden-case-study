import { of } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import {
  BasePolicyEditDefinition,
  MultiStepPolicyEditDialogComponent,
  ossPolicyEditRegister,
  PolicyCategory,
  PolicyListService,
} from "../../../app/admin-console/organizations/policies";

import {
  createPolicyRegistry,
  fromAngularDefinition,
  policyDescriptionKeys,
  policyRegistryFromRegister,
  policyTitleKeys,
} from "./policy-registry";

// The SDK `PolicyType` enum is not loaded under Jest; distinct numbers stand in for it.
const T = {
  RequireSso: 1,
  SendOptions: 2,
  SingleOrg: 3,
} as unknown as Record<string, PolicyType>;

class TestPolicy extends BasePolicyEditDefinition {
  name: string;
  description = "desc";
  component = null as never;
  constructor(
    public type: PolicyType,
    public category: PolicyCategory,
    public priority: number,
    name = `policy-${type}`,
  ) {
    super();
    this.name = name;
  }
  display$(organization: Organization) {
    return of(this.name === organization.name);
  }
}

describe("policy registry", () => {
  it("matches PolicyListService's order and sections for the OSS register", () => {
    const registry = policyRegistryFromRegister(ossPolicyEditRegister);
    const list = new PolicyListService(ossPolicyEditRegister);

    expect(registry.policies.map((p) => p.editor.definition)).toEqual(list.getPolicies());
    expect(
      registry.sections.map((s) => [s.category, s.labelKey, s.policies.map((p) => p.type)]),
    ).toEqual(list.sections.map((s) => [s.category, s.labelKey, s.policies.map((p) => p.type)]));
  });

  it("breaks priority ties by registration order, so appended (bit-web) policies keep theirs", () => {
    const a = new TestPolicy(T.SingleOrg, PolicyCategory.DataControl, 10);
    const b = new TestPolicy(T.RequireSso, PolicyCategory.DataControl, 10);
    const c = new TestPolicy(T.SendOptions, PolicyCategory.DataControl, 5);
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

  it("binds display$ and enabled to the Angular definition", (done) => {
    const angular = new TestPolicy(T.SingleOrg, PolicyCategory.DataControl, 1, "Org");
    const policy = fromAngularDefinition(angular);
    expect(policy.enabled({ enabled: true } as PolicyResponse)).toBe(true);
    policy.display$({ name: "Org" } as Organization, {} as ConfigService).subscribe((visible) => {
      expect(visible).toBe(true);
      done();
    });
  });

  it("falls back to the legacy keys when no VFO1 key is set", () => {
    const policy = fromAngularDefinition(
      new TestPolicy(T.SingleOrg, PolicyCategory.DataControl, 1, "name"),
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

  it("keeps a definition Angular when it opens a dialog its React editor doesn't port", () => {
    const definition = Object.assign(
      Object.create(Object.getPrototypeOf(ossPolicyEditRegister[0])),
      {
        ...ossPolicyEditRegister[0],
        // A drawer editor (two-step login) registered with a custom dialog.
        editDialogComponent: MultiStepPolicyEditDialogComponent,
      },
    );
    const [policy] = policyRegistryFromRegister([definition]).policies;
    expect(policy.editor.kind).toBe("angular");
  });

  it("keeps a definition Angular when no React editor is registered for its component", () => {
    const [policy] = policyRegistryFromRegister(ossPolicyEditRegister, new Map()).policies;
    expect(policy.editor.kind).toBe("angular");
  });
});
