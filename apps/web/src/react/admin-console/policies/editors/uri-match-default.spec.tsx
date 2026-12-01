import { fireEvent, screen, waitFor } from "@testing-library/react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { UriMatchStrategy } from "@bitwarden/common/models/domain/domain-service";
import { OrgKey } from "@bitwarden/common/types/key";
import { ServiceLocator } from "@bitwarden/react-core";

import { loaded, renderDrawer, saveButton, saveDisabled } from "../policy-edit-drawer.test-utils";
import { PolicyRequestContext } from "../policy-editor";
import { ossPolicyEditRegister } from "../policy-register";

import { uriMatchDefaultPolicyEditor } from "./uri-match-default";

const ctx: PolicyRequestContext = {
  t: (key) => key,
  organization: {} as Organization,
  services: {} as ServiceLocator,
  orgKey: {} as OrgKey,
};

describe("URI match default policy definition", () => {
  it("has the Angular definition's attributes", () => {
    const policy = ossPolicyEditRegister.find((p) => p.name === "uriMatchDetectionPolicy");
    expect(policy).toBeDefined();
    expect(policy!.description).toBe("uriMatchDetectionPolicyDescV2");
    expect(policy!.prerequisiteKey).toBe("requireSsoPolicyReqV2");
  });
});

describe("URI match default editor", () => {
  it("offers base domain, host, exact and never, in that order", async () => {
    renderDrawer({ editor: uriMatchDefaultPolicyEditor });
    await loaded();
    fireEvent.mouseDown(document.getElementById("uriMatchDetection")!);
    const options = await screen.findAllByRole("option", { hidden: true });
    expect(options.map((o) => o.textContent?.trim())).toEqual([
      "baseDomain",
      "host",
      "exact",
      "never",
    ]);
  });

  it("loads the saved setting", async () => {
    expect(
      uriMatchDefaultPolicyEditor.defaultValues({
        enabled: true,
        data: { uriMatchDetection: UriMatchStrategy.Host },
      } as PolicyStatusResponse).data,
    ).toEqual({ uriMatchDetection: UriMatchStrategy.Host });

    renderDrawer({
      editor: uriMatchDefaultPolicyEditor,
      response: {
        enabled: true,
        canToggleState: true,
        data: { uriMatchDetection: UriMatchStrategy.Host },
      },
    });
    await loaded();
    expect(screen.getByTestId("bit-select-value").textContent).toContain("host");
  });

  it("saves the selected setting", async () => {
    const { putPolicy } = renderDrawer({
      editor: uriMatchDefaultPolicyEditor,
      response: {
        enabled: true,
        canToggleState: true,
        data: { uriMatchDetection: UriMatchStrategy.Domain },
      },
    });
    await loaded();
    fireEvent.mouseDown(document.getElementById("uriMatchDetection")!);
    const options = await screen.findAllByRole("option", { hidden: true });
    fireEvent.click(options.find((o) => o.textContent?.trim() === "exact")!);
    await waitFor(() => expect(saveDisabled()).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(putPolicy).toHaveBeenCalled());
    expect(putPolicy.mock.calls[0][2].policy.data).toEqual({
      uriMatchDetection: UriMatchStrategy.Exact,
    });
  });

  it("throws when building a request without a selected setting", () => {
    expect(() =>
      uriMatchDefaultPolicyEditor.buildRequest!(
        { enabled: true, data: { uriMatchDetection: null } },
        ctx,
      ),
    ).toThrow("invalidUriMatchDefaultPolicySetting");
  });
});
