import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { DEFAULT_FILL_ASSIST_RULES_URL } from "@bitwarden/common/autofill/constants";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { OrgKey } from "@bitwarden/common/types/key";
import { ServiceLocator } from "@bitwarden/react-core";

import { loaded, renderDrawer, saveDisabled } from "../policy-edit-drawer.test-utils";
import { PolicyEditorValues, PolicyRequestContext } from "../policy-editor";
import { ossPolicyEditRegister } from "../policy-register";

import { fillAssistPolicyEditor, RuleSource } from "./fill-assist";

const DEFAULT_URL = "https://fillassist.bitwarden.com";
// A historical value of DEFAULT_FILL_ASSIST_RULES_URL (LEGACY_DEFAULT_FILL_ASSIST_RULES_URLS).
const LEGACY_GITHUB_URL = "https://github.com/bitwarden/map-the-web/releases/latest/download";
const CUSTOM_URL = "https://custom.example.com/rules";
const CUSTOM_URL_HOST_PATH = "custom.example.com/rules";
const URL_INPUT_ID = "fill-assist-policy_input_rules-url";

type FillAssistValues = PolicyEditorValues<{ ruleSource: RuleSource; rulesUrl: string }>;

const ctx: PolicyRequestContext = {
  t: (key) => key,
  organization: {} as Organization,
  services: {} as ServiceLocator,
  orgKey: {} as OrgKey,
};

function response(enabled: boolean, data: object | null) {
  return { enabled, data } as PolicyStatusResponse;
}

function values(ruleSource: RuleSource, rulesUrl: string, enabled = true): FillAssistValues {
  return { enabled, data: { ruleSource, rulesUrl } };
}

const invalid = (v: FillAssistValues) => fillAssistPolicyEditor.invalid!(v, ctx);
const buildRequest = (v: FillAssistValues) => fillAssistPolicyEditor.buildRequest!(v, ctx);

function definition() {
  const found = ossPolicyEditRegister.find((p) => p.name === "fillAssistPolicyV2");
  expect(found).toBeDefined();
  return found!;
}

describe("fill assist policy definition", () => {
  it("has the Angular definition's attributes", () => {
    const policy = definition();
    expect(policy.description).toBe("fillAssistPolicyDesc");
    expect(policy.prerequisiteKey).toBe("requireSingleOrganizationPolicy");
    expect(policy.prerequisiteKeyVfo1).toBe("requireSingleOrganizationPolicyVfo1");
  });

  it("gates display$ on the FillAssistTargetingRules feature flag", async () => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag$.mockReturnValue(of(true));

    expect(await firstValueFrom(definition().display$({} as Organization, configService))).toBe(
      true,
    );
    expect(configService.getFeatureFlag$).toHaveBeenCalledWith(
      FeatureFlag.FillAssistTargetingRules,
    );
  });

  it("hides display$ when the FillAssistTargetingRules feature flag is off", async () => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag$.mockReturnValue(of(false));

    expect(await firstValueFrom(definition().display$({} as Organization, configService))).toBe(
      false,
    );
  });

  it("opens in the single-step drawer", () => {
    expect(fillAssistPolicyEditor.presentation).toBeUndefined();
    expect(fillAssistPolicyEditor.steps).toBeUndefined();
  });
});

describe("fill assist editor values", () => {
  it("defaults to the Default source with an empty URL when there is no data", () => {
    expect(fillAssistPolicyEditor.defaultValues(response(false, null)).data).toEqual({
      ruleSource: RuleSource.Default,
      rulesUrl: "",
    });
  });

  it("selects Default and clears the URL when the data has no rulesUrl", () => {
    expect(fillAssistPolicyEditor.defaultValues(response(false, {})).data).toEqual({
      ruleSource: RuleSource.Default,
      rulesUrl: "",
    });
  });

  it.each([
    ["the current default", DEFAULT_URL],
    ["a legacy default", LEGACY_GITHUB_URL],
  ])("selects Default when the stored URL is %s", (_, rulesUrl) => {
    expect(fillAssistPolicyEditor.defaultValues(response(true, { rulesUrl })).data).toEqual({
      ruleSource: RuleSource.Default,
      rulesUrl: "",
    });
  });

  it("selects Custom with the host and path when the stored URL is not a default", () => {
    expect(
      fillAssistPolicyEditor.defaultValues(response(true, { rulesUrl: CUSTOM_URL })).data,
    ).toEqual({ ruleSource: RuleSource.Custom, rulesUrl: CUSTOM_URL_HOST_PATH });
  });
});

describe("fill assist URL validation", () => {
  it("is valid with Default selected, even when the URL is empty", () => {
    expect(invalid(values(RuleSource.Default, ""))).toBe(false);
  });

  it.each([
    ["empty", ""],
    ["not a URL", "not a url"],
  ])("is invalid with Custom selected and a URL that is %s", (_, url) => {
    expect(invalid(values(RuleSource.Custom, url))).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["not a URL", "not a url"],
  ])("is invalid with Custom and a URL that is %s, even while the policy is off", (_, url) => {
    expect(invalid(values(RuleSource.Custom, url, false))).toBe(true);
  });

  it("accepts a host and path", () => {
    expect(invalid(values(RuleSource.Custom, "example.com/rules"))).toBe(false);
  });

  it.each([
    ["https:example.com/rules"],
    ["https:/example.com/rules"],
    ["https://example.com/rules"],
  ])("stays valid while an https:// prefix is being typed: %s", (url) => {
    expect(invalid(values(RuleSource.Custom, url))).toBe(false);
  });

  it.each([
    ["http://example.com/rules"],
    ["ftp://example.com/rules"],
    ["javascript:alert(1)"],
    ["mailto:x@y.com"],
    ["http:/example.com/rules"],
    ["http:example.com/rules"],
  ])("rejects a non-https protocol: %s", (url) => {
    expect(invalid(values(RuleSource.Custom, url))).toBe(true);
  });

  it.each([
    ["example.com/git:/main"],
    ["example.com/segment:/other"],
    ["example.com/foo?x=:/bar"],
    ["example.com/foo#:/bar"],
  ])("accepts a colon and slash in the path, query or fragment: %s", (url) => {
    expect(invalid(values(RuleSource.Custom, url))).toBe(false);
  });
});

describe("fill assist request", () => {
  it("submits the default sentinel regardless of a URL left in the form", async () => {
    const request = await buildRequest(values(RuleSource.Default, "example.com/rules"));
    expect(request.policy.data).toEqual({ rulesUrl: DEFAULT_FILL_ASSIST_RULES_URL });
    expect(DEFAULT_FILL_ASSIST_RULES_URL).toBe(DEFAULT_URL);
  });

  it("does not throw when saving an enabled policy without a URL under Default", async () => {
    const request = Promise.resolve().then(() =>
      buildRequest(values(RuleSource.Default, "", true)),
    );
    await expect(request).resolves.toBeDefined();
  });

  it.each([
    ["prepends https://", "acme.example.com/rules"],
    ["does not double-prefix https://", "https://acme.example.com/rules"],
    ["trims surrounding whitespace", "  acme.example.com/rules  "],
    ["strips a trailing slash", "acme.example.com/rules/"],
    ["strips trailing slashes", "acme.example.com/rules//"],
  ])("%s when saving a custom URL", async (_, rulesUrl) => {
    const request = await buildRequest(values(RuleSource.Custom, rulesUrl));
    expect(request.policy.data).toEqual({ rulesUrl: "https://acme.example.com/rules" });
  });

  it.each([[true], [false]])(
    "throws when saving Custom without a URL (policy enabled: %s)",
    async (enabled) => {
      await expect(async () =>
        buildRequest(values(RuleSource.Custom, "", enabled)),
      ).rejects.toThrow("invalidFillAssistRulesUrlV2");
    },
  );
});

describe("fill assist fields", () => {
  const env = (cloud: boolean) => ({ isCloud: () => cloud });

  function render(data: object | null = null, cloud = true) {
    const environment$ = new BehaviorSubject(env(cloud));
    const result = renderDrawer({
      editor: fillAssistPolicyEditor,
      extra: [[EnvironmentService, { environment$ }]],
      response: { enabled: true, canToggleState: true, data },
    });
    return { ...result, environment$ };
  }

  const radio = (source: RuleSource) =>
    document.getElementById(
      `fill-assist-policy_input_rule-source-${source}-input`,
    ) as HTMLInputElement;
  const urlInput = () => document.getElementById(URL_INPUT_ID) as HTMLInputElement | null;

  it("selects Default and hides the URL field on a new policy", async () => {
    render();
    await loaded();
    expect(radio("default").checked).toBe(true);
    expect(urlInput()).toBeNull();
  });

  it("selects Custom for a stored custom URL", async () => {
    render({ rulesUrl: CUSTOM_URL });
    await loaded();
    expect(radio("custom").checked).toBe(true);
    expect(urlInput()!.value).toBe(CUSTOM_URL_HOST_PATH);
  });

  it("shows the URL field for Custom, hides it for Default, and keeps the typed URL", async () => {
    render();
    await loaded();
    fireEvent.click(radio("custom"));
    await waitFor(() => expect(urlInput()).not.toBeNull());
    fireEvent.change(urlInput()!, { target: { value: "example.com/rules" } });

    fireEvent.click(radio("default"));
    await waitFor(() => expect(urlInput()).toBeNull());

    fireEvent.click(radio("custom"));
    await waitFor(() => expect(urlInput()).not.toBeNull());
    expect(urlInput()!.value).toBe("example.com/rules");
  });

  it("blocks saving Custom with an empty URL and shows the custom message, not 'required'", async () => {
    render({ rulesUrl: CUSTOM_URL });
    await loaded();
    fireEvent.change(urlInput()!, { target: { value: "" } });
    fireEvent.blur(urlInput()!);
    await waitFor(() => expect(saveDisabled()).toBe(true));
    expect(await screen.findByText("invalidFillAssistRulesUrlV2")).toBeTruthy();
    expect(screen.queryByText("inputRequired")).toBeNull();
  });

  it("strips an upper-case HTTPS:// prefix on blur and stays valid", async () => {
    render({ rulesUrl: CUSTOM_URL });
    await loaded();
    fireEvent.change(urlInput()!, { target: { value: "HTTPS://example.com/rules" } });
    fireEvent.blur(urlInput()!);
    await waitFor(() => expect(urlInput()!.value).toBe("example.com/rules"));
    expect(saveDisabled()).toBe(false);
    expect(screen.queryByText("invalidFillAssistRulesUrlV2")).toBeNull();
  });

  it("shows the rule source for cloud and hides it once the environment is self-hosted", async () => {
    const { environment$ } = render();
    await loaded();
    expect(screen.getByText("fillAssistRuleSource")).toBeTruthy();
    act(() => environment$.next(env(false)));
    await waitFor(() => expect(screen.queryByText("fillAssistRuleSource")).toBeNull());
  });
});
