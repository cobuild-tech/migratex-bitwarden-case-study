import { createElement, ReactElement } from "react";

import { DialogScope } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

// apps/web/test.setup.ts stubs getComputedStyle as `display: none`; role queries need a visible one.
export function mockComputedStyle() {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
}

export function renderDialog(
  component: () => ReactElement,
  data: unknown,
  services: [unknown, unknown][],
) {
  const ref = { close: jest.fn().mockResolvedValue(true) };
  const result = renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(component)),
    services,
  );
  return { ...result, ref };
}
