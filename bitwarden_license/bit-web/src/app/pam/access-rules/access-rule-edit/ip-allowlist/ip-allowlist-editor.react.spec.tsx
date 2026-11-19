import { fireEvent, screen } from "@testing-library/react";
import { createElement, useState } from "react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { CidrValidationService } from "./cidr-validation.service";
import { CidrRow, cidrArrayErrors, cidrRow, IpAllowlistEditor } from "./ip-allowlist-editor.react";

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

type Spies = { changes: CidrRow[][]; seeds: CidrRow[][]; touched: number };

function Host({
  initial,
  readonly,
  spies,
}: {
  initial: CidrRow[];
  readonly?: boolean;
  spies: Spies;
}) {
  const [rows, setRows] = useState(initial);
  const [touched, setTouched] = useState(false);
  return (
    <IpAllowlistEditor
      rows={rows}
      onChange={(r) => {
        spies.changes.push(r);
        setRows(r);
      }}
      onSeed={(r) => {
        spies.seeds.push(r);
        setRows(r);
      }}
      touched={touched}
      onTouched={() => {
        spies.touched++;
        setTouched(true);
      }}
      touchAllVersion={0}
      readonly={readonly}
    />
  );
}

function setup(values: string[] = [], readonly = false) {
  const spies: Spies = { changes: [], seeds: [], touched: 0 };
  renderWithServices(
    createElement(Host, { initial: values.map((v) => cidrRow(v)), readonly, spies }),
    [[CidrValidationService, { isValid: (v: string) => v.includes("/") }]],
  );
  return spies;
}

const inputs = () => screen.getAllByPlaceholderText("accessRuleIpAllowlistCidrPlaceholder");
const removeButtons = () =>
  screen.queryAllByRole("button", { name: "accessRuleIpAllowlistRemoveRow" });
const addButton = () => document.getElementById("ip-allowlist-editor_button_add-row")!;

describe("IpAllowlistEditor", () => {
  it("seeds a single blank row (not a user edit) when empty", () => {
    const spies = setup();
    expect(inputs()).toHaveLength(1);
    expect(spies.seeds).toHaveLength(1);
    expect(spies.changes).toHaveLength(0);
  });

  it("leaves a pre-seeded list untouched", () => {
    const spies = setup(["10.0.0.0/8"]);
    expect(inputs()).toHaveLength(1);
    expect(spies.seeds).toHaveLength(0);
  });

  it("appends a blank row without dirtying and marks the list touched", () => {
    const spies = setup(["10.0.0.0/8"]);
    fireEvent.click(addButton());
    expect(inputs()).toHaveLength(2);
    expect(spies.changes).toHaveLength(0);
    expect(spies.touched).toBe(1);
  });

  it("removes a row as a user edit and keeps one blank row after the last", () => {
    const spies = setup(["10.0.0.0/8", "192.168.0.0/16"]);
    fireEvent.click(removeButtons()[0]);
    expect(inputs().map((i) => (i as HTMLInputElement).value)).toEqual(["192.168.0.0/16"]);
    expect(spies.changes).toHaveLength(1);
    expect(removeButtons()).toHaveLength(0);
  });

  it("offers remove on every row only when more than one exists, and never read-only", () => {
    setup(["a/1", "b/2"]);
    expect(removeButtons()).toHaveLength(2);
  });

  it("withholds remove and add when read-only", () => {
    setup(["a/1", "b/2"], true);
    expect(removeButtons()).toHaveLength(0);
    expect(document.getElementById("ip-allowlist-editor_button_add-row")).toBeNull();
  });

  it("shows the format error on a malformed row once blurred", () => {
    setup(["10.0.0.0/8"]);
    fireEvent.change(inputs()[0], { target: { value: "bogus" } });
    fireEvent.blur(inputs()[0]);
    expect(screen.getByText(/accessRuleIpAllowlistInvalidCidr/)).toBeTruthy();
  });

  it("marks both rows of a duplicate pair at once, and clears them once they differ", () => {
    setup(["10.0.0.0/8", "10.0.0.0/8"]);
    expect(screen.getAllByText(/accessRuleIpAllowlistDuplicateCidr/)).toHaveLength(2);

    fireEvent.change(inputs()[1], { target: { value: "11.0.0.0/8" } });
    expect(screen.queryAllByText(/accessRuleIpAllowlistDuplicateCidr/)).toHaveLength(0);
  });

  it("prefers the format error over the duplicate one", () => {
    setup(["bogus", "bogus"]);
    expect(screen.getAllByText(/accessRuleIpAllowlistInvalidCidr/)).toHaveLength(2);
    expect(screen.queryAllByText(/accessRuleIpAllowlistDuplicateCidr/)).toHaveLength(0);
  });

  it("shows the at-least-one error only after the list is touched", () => {
    setup([""]);
    expect(screen.queryByText("accessRuleIpAllowlistAtLeastOne")).toBeNull();
    fireEvent.blur(inputs()[0]);
    expect(screen.getByText("accessRuleIpAllowlistAtLeastOne")).toBeTruthy();
  });
});

describe("cidrArrayErrors", () => {
  it("reports duplicates before emptiness, and nothing for a valid list", () => {
    expect(cidrArrayErrors([cidrRow("a"), cidrRow(" a ")])).toEqual({ duplicateCidrs: true });
    expect(cidrArrayErrors([cidrRow(""), cidrRow(" ")])).toEqual({ atLeastOneCidr: true });
    expect(cidrArrayErrors([cidrRow("a"), cidrRow("")])).toBeNull();
  });
});
