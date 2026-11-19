import { fireEvent, screen, within } from "@testing-library/react";

import { TableDataSource } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { mockComputedStyle } from "../onboarding/dialog-test-utils.react";

import type { ApplicationTableDataSource } from "./app-table-row-scrollable.component";
import { AppTableRowScrollable } from "./app-table-row-scrollable.react";
import { AppTableRowScrollableM11, allAppsSelected } from "./app-table-row-scrollable-m11.react";

beforeAll(mockComputedStyle);

const row = (applicationName: string, isMarkedAsCritical = false) =>
  ({
    applicationName,
    isMarkedAsCritical,
    atRiskPasswordCount: 1,
    passwordCount: 2,
    atRiskMemberCount: 3,
    memberCount: 4,
    iconCipher: undefined,
  }) as unknown as ApplicationTableDataSource;

const source = (rows: ApplicationTableDataSource[]) => {
  const ds = new TableDataSource<ApplicationTableDataSource>();
  ds.data = rows;
  return ds;
};

describe("allAppsSelected", () => {
  it("matches the Angular rule", () => {
    const rows = [row("a.com"), row("b.com")];
    expect(allAppsSelected(rows, new Set(["a.com", "b.com"]))).toBe(true);
    expect(allAppsSelected(rows, new Set(["a.com"]))).toBe(false);
    expect(allAppsSelected([], new Set())).toBe(false);
    expect(allAppsSelected(undefined, new Set())).toBe(false);
    expect(allAppsSelected(rows, undefined)).toBe(false);
  });
});

describe("AppTableRowScrollableM11", () => {
  const renderTable = (selected: string[], handlers: Record<string, jest.Mock> = {}) =>
    renderWithServices(
      <AppTableRowScrollableM11
        dataSource={source([row("a.com"), row("b.com", true)])}
        selectedUrls={new Set(selected)}
        openApplication="a.com"
        showAppAtRiskMembers={handlers.show ?? jest.fn()}
        onCheckboxChange={handlers.check}
        onSelectAllChange={handlers.all}
      />,
      [],
    );

  it("should emit selectAllChange true / false", () => {
    const all = jest.fn();
    const { unmount } = renderTable([], { all });
    fireEvent.click(screen.getByTestId("selectAll"));
    expect(all).toHaveBeenCalledWith(true);
    unmount();

    renderTable(["a.com", "b.com"], { all });
    const box = screen.getByTestId("selectAll") as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.getAttribute("aria-label")).toBe("deselectAll");
    fireEvent.click(box);
    expect(all).toHaveBeenLastCalledWith(false);
  });

  it("should leave select-all unchecked when any row is unchecked", () => {
    renderTable(["a.com"]);
    expect((screen.getByTestId("selectAll") as HTMLInputElement).checked).toBe(false);
  });

  it("should emit checkboxChange with application name and checked state", () => {
    const check = jest.fn();
    renderTable(["b.com"], { check });
    const boxes = screen.getAllByRole("checkbox").slice(1) as HTMLInputElement[];
    fireEvent.click(boxes[0]);
    expect(check).toHaveBeenCalledWith({ applicationName: "a.com", checked: true });
    fireEvent.click(boxes[1]);
    expect(check).toHaveBeenLastCalledWith({ applicationName: "b.com", checked: false });
  });

  it("should open the drawer on click / Enter and highlight the open row", () => {
    const show = jest.fn();
    renderTable([], { show });
    const cell = screen.getAllByRole("button", { name: "atRiskPasswords 1" })[0];
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: "Enter" });
    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenCalledWith("a.com");
    expect(cell.className).toContain("tw-bg-primary-100");
    expect(screen.getByText("criticalBadge")).not.toBeNull();
  });
});

describe("AppTableRowScrollable (v1)", () => {
  it("should show checkbox for non-critical rows, star for critical, and the unmark menu", () => {
    const checkboxChange = jest.fn();
    const show = jest.fn();
    renderWithServices(
      <AppTableRowScrollable
        dataSource={source([row("a.com"), row("b.com", true)])}
        showRowCheckBox
        showRowMenuForCriticalApps
        showAppAtRiskMembers={show}
        unmarkAsCritical={jest.fn()}
        checkboxChange={checkboxChange}
      />,
      [],
    );
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(1);
    fireEvent.click(boxes[0]);
    expect(checkboxChange.mock.calls[0][0]).toBe("a.com");
    expect(show).not.toHaveBeenCalled();

    const rows = screen.getAllByTestId("total-membership");
    fireEvent.click(rows[1]);
    expect(show).toHaveBeenCalledWith("b.com");
    expect(screen.getAllByRole("button", { name: "options" })).toHaveLength(2);
    expect(
      within(rows[0].closest("tr")!).getAllByRole("button", { name: "viewItem" }),
    ).toHaveLength(6);
  });
});
