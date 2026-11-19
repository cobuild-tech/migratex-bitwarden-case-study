import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";
import { IntegrationType } from "@bitwarden/common/enums";
import { DialogScope, DialogService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import {
  ConnectDatadogDialog,
  ConnectHecDialog,
  ConnectViaHecTokenDialog,
} from "./connect-dialogs.react";

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

function settings(config?: Record<string, string>, template?: Record<string, string>): Integration {
  return {
    name: "Splunk",
    image: "",
    linkURL: "",
    type: IntegrationType.EVENT,
    urlHelperLinkText: "https://helper",
    organizationIntegration: config
      ? ({
          getConfiguration: () => config,
          integrationConfiguration: [{ getTemplate: () => template ?? null }],
        } as unknown as Integration["organizationIntegration"])
      : undefined,
  };
}

function setup(component: () => JSX.Element, data: Integration, confirm = true) {
  const ref = { close: jest.fn().mockResolvedValue(true) };
  const openSimpleDialog = jest.fn().mockResolvedValue(confirm);
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data: { settings: data } },
      createElement(component),
    ),
    [[DialogService, { openSimpleDialog }]],
  );
  return { ref, openSimpleDialog };
}

describe("connect dialogs", () => {
  it("datadog: blocks an invalid form, then returns the edited result", async () => {
    const data = settings();
    const { ref } = setup(ConnectDatadogDialog, data);
    expect(screen.getByText("connectIntegrationButtonDesc:Splunk")).toBeTruthy();
    expect(screen.getByPlaceholderText("https://helper")).toBeTruthy();
    expect(screen.getByText("save")).toBeTruthy();
    expect(screen.queryByLabelText("delete")).toBeNull();

    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(screen.getAllByText(/required/i).length).toBeGreaterThan(0));
    expect(ref.close).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^url/), { target: { value: "https://dd" } });
    fireEvent.change(screen.getByLabelText(/^apiKey/), { target: { value: "key" } });
    fireEvent.click(screen.getByText("save"));
    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith({
        integrationSettings: data,
        url: "https://dd",
        apiKey: "key",
        service: "Splunk",
        success: "edit",
      }),
    );
  });

  it("hec: prefills from configuration/template and deletes after confirmation", async () => {
    const data = settings({ uri: "https://hec", token: "tok" }, { index: "main" });
    const { ref, openSimpleDialog } = setup(ConnectHecDialog, data);
    expect(screen.getByText("update")).toBeTruthy();
    expect(screen.getByText("repositoryNameHint")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("delete"));
    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith({
        integrationSettings: data,
        url: "https://hec",
        bearerToken: "tok",
        index: "main",
        service: "Splunk",
        success: "delete",
      }),
    );
    expect(openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "deleteItem" },
      content: { key: "deleteItemConfirmation" },
      type: "warning",
    });
  });

  it("hec token: does not close when delete is not confirmed; saves token result", async () => {
    const data = settings({ uri: "https://collector", token: "t" });
    const { ref } = setup(ConnectViaHecTokenDialog, data, false);
    expect(screen.getByText("httpEventCollectorUrl")).toBeTruthy();
    expect(screen.queryByText("index")).toBeNull();

    fireEvent.click(screen.getByLabelText("delete"));
    await waitFor(() => expect(ref.close).not.toHaveBeenCalled());

    fireEvent.click(screen.getByText("update"));
    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith({
        integrationSettings: data,
        url: "https://collector",
        token: "t",
        service: "Splunk",
        success: "edit",
      }),
    );
  });

  it("datadog: an empty integration name blocks submit (hidden required service control)", async () => {
    const data = { ...settings({ uri: "https://dd", apiKey: "k" }), name: "" };
    const { ref } = setup(ConnectDatadogDialog, data);
    fireEvent.click(screen.getByText("update"));
    await new Promise((r) => setTimeout(r, 20));
    expect(ref.close).not.toHaveBeenCalled();
  });
});
