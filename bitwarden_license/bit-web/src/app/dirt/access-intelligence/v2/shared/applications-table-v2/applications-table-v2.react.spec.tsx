import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";

import { TableDataSource } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { mockComputedStyle } from "../../../onboarding/dialog-test-utils.react";

import type { ApplicationTableRowV2 } from "./applications-table-v2.component";
import { ApplicationsTableV2, ApplicationsTableV2Props } from "./applications-table-v2.react";

beforeAll(mockComputedStyle);

const row = (applicationName: string, isMarkedAsCritical = false): ApplicationTableRowV2 => ({
  applicationName,
  isMarkedAsCritical,
  atRiskPasswordCount: 1,
  passwordCount: 2,
  atRiskMemberCount: 3,
  memberCount: 4,
});

const renderTable = (
  rows: ApplicationTableRowV2[],
  props: Partial<ApplicationsTableV2Props> = {},
) => {
  const dataSource = new TableDataSource<ApplicationTableRowV2>();
  dataSource.data = rows;
  return renderWithServices(<ApplicationsTableV2 dataSource={dataSource} {...props} />, []);
};

const selectAll = () => screen.queryByTestId("selectAll") as HTMLInputElement | null;
const stars = (container: HTMLElement) => container.querySelectorAll(".bwi-star-f").length;

describe("ApplicationsTableV2", () => {
  it("should render rows with a globe icon when no cipher", () => {
    const { container } = renderTable([row("a.com"), row("b.com")]);
    expect(screen.getAllByTestId("total-membership")).toHaveLength(2);
    expect(container.querySelectorAll(".bwi-globe")).toHaveLength(2);
  });

  it("should disable select-all when empty and enable it with data", () => {
    const { unmount } = renderTable([]);
    expect(selectAll()!.disabled).toBe(true);
    unmount();
    renderTable([row("a.com")]);
    expect(selectAll()!.disabled).toBe(false);
    expect(selectAll()!.getAttribute("aria-label")).toBe("selectAll");
  });

  it("should check select-all only when every filtered row is selected", () => {
    const { unmount } = renderTable([row("a.com"), row("b.com")], {
      selectedUrls: new Set(["a.com"]),
    });
    expect(selectAll()!.checked).toBe(false);
    unmount();
    renderTable([row("a.com"), row("b.com")], { selectedUrls: new Set(["a.com", "b.com"]) });
    expect(selectAll()!.checked).toBe(true);
  });

  it("should emit selectAllChange and checkboxChange", () => {
    const onSelectAllChange = jest.fn();
    const onCheckboxChange = jest.fn();
    renderTable([row("a.com")], { onSelectAllChange, onCheckboxChange });
    fireEvent.click(selectAll()!);
    expect(onSelectAllChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "selectApplication" }));
    expect(onCheckboxChange).toHaveBeenCalledWith({ applicationName: "a.com", checked: true });
  });

  it("should update when selectedUrls changes", () => {
    const dataSource = new TableDataSource<ApplicationTableRowV2>();
    dataSource.data = [row("a.com")];
    function Harness() {
      const [selected, setSelected] = useState(new Set<string>());
      return (
        <>
          <button type="button" onClick={() => setSelected(new Set(["a.com"]))}>
            select
          </button>
          <ApplicationsTableV2 dataSource={dataSource} selectedUrls={selected} />
        </>
      );
    }
    renderWithServices(<Harness />, []);
    const box = () =>
      screen.getByRole("checkbox", { name: "selectApplication" }) as HTMLInputElement;
    expect(box().checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "select" }));
    expect(box().checked).toBe(true);
  });

  it("should emit showAppAtRiskMembers and highlight the open app", () => {
    const onShowAppAtRiskMembers = jest.fn();
    renderTable([row("a.com")], { onShowAppAtRiskMembers, openApplication: "a.com" });
    const cell = screen.getByTestId("total-membership");
    fireEvent.keyDown(cell, { key: " " });
    expect(onShowAppAtRiskMembers).toHaveBeenCalledWith("a.com");
    expect(cell.className).toContain("tw-bg-primary-100");
  });

  describe("showStar / showCheckbox", () => {
    it("critical tab: stars on every row, no checkboxes, unmark menu", () => {
      const onUnmarkAsCritical = jest.fn();
      const { container } = renderTable([row("a.com", true), row("b.com")], { onUnmarkAsCritical });
      expect(stars(container)).toBe(2);
      expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
      expect(selectAll()).toBeNull();
      expect(screen.getAllByRole("button", { name: "options" })).toHaveLength(2);
    });

    it("default: star for critical, checkbox otherwise", () => {
      const { container } = renderTable([row("a.com", true), row("b.com")]);
      expect(stars(container)).toBe(1);
      expect(screen.getAllByRole("checkbox", { name: "selectApplication" })).toHaveLength(1);
      expect(screen.queryByText("criticalBadge")).toBeNull();
    });

    it("showCriticalBadge: checkboxes on every row plus badge", () => {
      const { container } = renderTable([row("a.com", true), row("b.com")], {
        showCriticalBadge: true,
      });
      expect(stars(container)).toBe(0);
      expect(screen.getAllByRole("checkbox", { name: "selectApplication" })).toHaveLength(2);
      expect(screen.getByText("criticalBadge")).not.toBeNull();
    });
  });

  it("should sort by at-risk passwords descending on mount", () => {
    const low = { ...row("low.com"), atRiskPasswordCount: 1 };
    const high = { ...row("high.com"), atRiskPasswordCount: 9 };
    renderTable([low, high]);
    const titles = screen.getAllByTitle(/\.com$/).map((el) => el.getAttribute("title"));
    expect(titles).toEqual(["high.com", "low.com"]);
    const th = screen.getByRole("button", { name: "atRiskPasswords" }).closest("th")!;
    expect(th.getAttribute("aria-sort")).toBe("descending");
  });

  it("should truncate long names with a title", () => {
    const name = "x".repeat(200) + ".com";
    renderTable([row(name)]);
    expect(screen.getByTitle(name).className).toContain("tw-truncate");
  });
});
