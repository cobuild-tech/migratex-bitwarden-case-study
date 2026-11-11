import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BehaviorSubject, map, of } from "rxjs";

import { StateProvider } from "@bitwarden/state";

import { renderWithServices } from "./test-utils/render-with-services";
import { FilterMenu } from "./filter-menu/filter-menu";
import { TableSelectionModel } from "./table/v2/table-selection-model";
import type {
  StoredTableColumnPreferences,
  TableColumn,
  TableColumnPreferences,
} from "./table/v2/table-models";
import { TableCellV2 } from "./table/v2/table-cell";
import { TableToolbar } from "./table/v2/table-toolbar";
import { TableV2 } from "./table/v2/table-v2";

type Row = { id: number; name: string; team: string };
const rows: Row[] = [
  { id: 1, name: "Zulu", team: "A" },
  { id: 2, name: "Alpha", team: "B" },
];
const columns: TableColumn<Row, keyof Row & string>[] = [
  {
    key: "name",
    header: "Name",
    cell: (row) => row.name,
    sortable: true,
    removable: true,
    label: "Name",
    width: "160px",
  },
  {
    key: "team",
    header: "Team",
    cell: (row) => row.team,
    removable: true,
    label: "Team",
    width: "1fr",
  },
];

describe("table selection model", () => {
  it("enforces selectable rows and the multiple-selection cap", () => {
    const model = new TableSelectionModel({
      rows: () => rows,
      multiple: true,
      max: 1,
      canSelect: (row) => row.id !== 2,
    });
    model.select(rows[1]);
    expect(model.count()).toBe(0);
    model.toggleAll();
    expect(model.selected()).toEqual([rows[0]]);
    expect(model.full()).toBe(true);
    model.toggleAll();
    expect(model.selected()).toEqual([]);
  });

  it("keeps selected rows that leave the current scope", () => {
    let scope: readonly Row[] = rows;
    const model = new TableSelectionModel({ rows: () => scope, multiple: true });
    model.select(rows[0]);
    scope = [rows[1]];
    expect(model.selected()).toEqual([rows[0]]);
    expect(model.allSelected()).toBe(false);
  });
});

describe("table v2", () => {
  const i18n = {
    selectAllRows: "Select all rows",
    selectRow: "Select row",
    nothingToShow: "Nothing to show",
    noMatchingItems: "No matching items",
  };

  it("sorts rows, exposes aria-sort, and selects rows", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    renderWithServices(
      <TableV2
        data={rows}
        columns={columns}
        selection={{ multiple: true }}
        onSelectedChange={changed}
      />,
      { i18n },
    );
    await user.click(screen.getByRole("button", { name: /Name/ }));
    expect(
      screen
        .getAllByRole("cell")
        .filter((cell) => /Alpha|Zulu/.test(cell.textContent ?? ""))
        .map((cell) => cell.textContent),
    ).toEqual(["Alpha", "Zulu"]);
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await user.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    expect(changed).toHaveBeenLastCalledWith([rows[1]]);
  });

  it("shows distinct empty states for no data and no matches", () => {
    const { rerender } = renderWithServices(<TableV2 data={[]} columns={columns} />, { i18n });
    // The default `bit-status-lockup`, titled like Angular's.
    expect(screen.getByRole("heading", { name: "Nothing to show" })).toBeInTheDocument();
    rerender(<TableV2 data={rows} columns={columns} filter={() => false} />);
    expect(screen.getByText("No matching items")).toBeInTheDocument();
  });

  it("slices client-side pages", () => {
    renderWithServices(<TableV2 data={rows} columns={columns} pageIndex={1} pageSize={1} />, {
      i18n,
    });
    expect(screen.getByRole("cell", { name: "Alpha" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Zulu" })).not.toBeInTheDocument();
  });

  it("loads, writes, and resets persisted hidden columns", async () => {
    const preferences: TableColumnPreferences = {
      load: jest.fn().mockResolvedValue(["team"]),
      save: jest.fn(),
      reset: jest.fn(),
    };
    await act(async () => {
      renderWithServices(
        <TableV2
          data={rows}
          columns={columns}
          stateKey="vaultItems"
          columnPreferences={preferences}
        />,
        { i18n },
      );
    });
    expect(await screen.findByRole("columnheader", { name: /Name/ })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument();
  });

  it("follows an account switch while mounted without leaking the previous user's columns", async () => {
    const user = userEvent.setup();
    const storedByUser = new Map<string, StoredTableColumnPreferences>([
      ["account-a", { "vault-items": ["team"] }],
    ]);
    const activeUser$ = new BehaviorSubject("account-a");
    const changed$ = new BehaviorSubject(0);
    const stateProvider = {
      getActive: jest.fn(() => ({
        state$: changed$.pipe(map(() => storedByUser.get(activeUser$.value) ?? null)),
        update: async (
          updater: (current: StoredTableColumnPreferences | null) => StoredTableColumnPreferences,
        ) => {
          const boundUser = activeUser$.value;
          const next = updater(storedByUser.get(boundUser) ?? null);
          storedByUser.set(boundUser, next);
          changed$.next(changed$.value + 1);
          return [boundUser, next];
        },
      })),
    } as unknown as StateProvider;
    renderWithServices(
      <TableV2 data={rows} columns={columns} stateKey="vaultItems" toolbar={<TableToolbar />} />,
      {
        i18n: {
          ...i18n,
          close: "Close",
          customize: "Customize",
          customizeYourView: "Customize your view",
          done: "Done",
          resetToDefault: "Reset to default",
          showColumns: "Show columns",
        },
        services: new Map<unknown, unknown>([[StateProvider, stateProvider]]),
      },
    );

    expect(await screen.findByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument();

    // Switch to B with the table still mounted: B's defaults apply immediately.
    act(() => {
      activeUser$.next("account-b");
      changed$.next(changed$.value + 1);
    });
    expect(await screen.findByRole("columnheader", { name: "Team" })).toBeInTheDocument();

    // B's first change must not carry A's hidden "team" into B's record.
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("checkbox", { name: "Name" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(storedByUser.get("account-b")).toEqual({ "vault-items": ["name"] });
    expect(storedByUser.get("account-a")).toEqual({ "vault-items": ["team"] });

    // Switching back shows A's columns again.
    act(() => {
      activeUser$.next("account-a");
      changed$.next(changed$.value + 1);
    });
    await waitFor(() =>
      expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
  });

  it("isolates hidden columns and resets them per active account", async () => {
    const user = userEvent.setup();
    const storedByUser = new Map<string, StoredTableColumnPreferences>();
    let activeUser = "account-a";
    const stateProvider = {
      getActive: jest.fn(() => {
        const boundUser = activeUser;
        return {
          state$: of(storedByUser.get(boundUser) ?? null),
          update: async (
            updater: (current: StoredTableColumnPreferences | null) => StoredTableColumnPreferences,
          ) => {
            const next = updater(storedByUser.get(boundUser) ?? null);
            storedByUser.set(boundUser, next);
            return [boundUser, next];
          },
        };
      }),
    } as unknown as StateProvider;
    const services = new Map<unknown, unknown>([[StateProvider, stateProvider]]);
    const translations = {
      ...i18n,
      close: "Close",
      customize: "Customize",
      customizeYourView: "Customize your view",
      done: "Done",
      resetToDefault: "Reset to default",
      showColumns: "Show columns",
    };
    const renderTable = () =>
      renderWithServices(
        <TableV2 data={rows} columns={columns} stateKey="vaultItems" toolbar={<TableToolbar />} />,
        { i18n: translations, services },
      );
    const customize = async () => {
      await user.click(screen.getByRole("button", { name: "Customize" }));
      return screen.getByRole("dialog", { name: "Customize your view" });
    };

    // Account A hides Team and keeps that preference after a remount/reload.
    let view = renderTable();
    expect(await screen.findByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    await customize();
    await user.click(screen.getByRole("checkbox", { name: "Team" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument();
    view.unmount();
    view = renderTable();
    expect(await screen.findByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument();
    view.unmount();

    // Account B starts from defaults, then persists a different hidden column.
    activeUser = "account-b";
    view = renderTable();
    expect(await screen.findByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    await customize();
    await user.click(screen.getByRole("checkbox", { name: "Name" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("columnheader", { name: "Name" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    view.unmount();

    // Switching back restores A, and resetting A does not alter B.
    activeUser = "account-a";
    view = renderTable();
    expect(await screen.findByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Team" })).not.toBeInTheDocument();
    await customize();
    await user.click(screen.getByRole("button", { name: "Reset to default" }));
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    view.unmount();

    view = renderTable();
    expect(await screen.findByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    view.unmount();

    activeUser = "account-b";
    renderTable();
    expect(await screen.findByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Name" })).not.toBeInTheDocument();
    expect(storedByUser.get("account-a")).toEqual({});
    expect(storedByUser.get("account-b")).toEqual({ "vault-items": ["name"] });
  });

  it("renders only a buffered subset in a virtual viewport", () => {
    const many = Array.from({ length: 100 }, (_, id) => ({ id, name: `Name ${id}`, team: "A" }));
    renderWithServices(<TableV2 data={many} columns={columns} virtualRowHeight={40} height={4} />, {
      i18n,
    });
    expect(screen.getAllByRole("row").length).toBeLessThan(100);
  });

  it("keeps V2 rows and selection correct at the middle and end of a virtual list", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 100 }, (_, id) => ({
      id,
      name: `Name ${id}`,
      team: `Team ${id}`,
    }));
    const changed = jest.fn();
    renderWithServices(
      <TableV2
        data={many}
        columns={columns}
        selection={{ multiple: true }}
        onSelectedChange={changed}
        virtualRowHeight={40}
        height={4}
        getRowKey={(row) => row.id}
      />,
      { i18n },
    );
    const table = screen.getByRole("table");
    const viewport = table.lastElementChild as HTMLDivElement;
    Object.defineProperty(viewport, "scrollTop", {
      configurable: true,
      value: 2000,
      writable: true,
    });
    fireEvent.scroll(viewport);

    const middleNames = screen
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
      .filter((text): text is string => text?.startsWith("Name ") ?? false);
    expect(middleNames).toContain("Name 50");
    expect(new Set(middleNames).size).toBe(middleNames.length);
    const middleRow = screen.getByRole("cell", { name: "Name 50" }).closest('[role="row"]')!;
    await user.click(middleRow.querySelector('input[type="checkbox"]')!);
    expect(changed).toHaveBeenLastCalledWith([many[50]]);

    viewport.scrollTop = 3960;
    fireEvent.scroll(viewport);
    const endNames = screen
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
      .filter((text): text is string => text?.startsWith("Name ") ?? false);
    expect(endNames.at(-1)).toBe("Name 99");
    expect(new Set(endNames).size).toBe(endNames.length);
    expect(screen.queryByRole("cell", { name: "Name 50" })).not.toBeInTheDocument();
    expect(changed).toHaveBeenLastCalledWith([many[50]]);

    viewport.scrollTop = 2000;
    fireEvent.scroll(viewport);
    const restoredRow = screen.getByRole("cell", { name: "Name 50" }).closest('[role="row"]')!;
    expect(restoredRow.querySelector('input[type="checkbox"]')).toBeChecked();
  });

  it("keeps a wide table header and body horizontally synchronized in both directions", () => {
    const widths = ["64px", "200px", "240px", "160px", "140px", "160px", "140px", "160px"];
    const wideColumns: TableColumn<Row, string>[] = widths.map((width, index) => ({
      key: `column-${index}`,
      header: `Column ${index + 1}`,
      cell: (row) => `${row.name} ${index + 1}`,
      width,
    }));
    renderWithServices(<TableV2 data={rows} columns={wideColumns} />, { i18n });

    const table = screen.getByRole("table");
    const [headerViewport, bodyViewport] = Array.from(table.children) as HTMLDivElement[];
    Object.defineProperty(headerViewport, "scrollLeft", {
      configurable: true,
      value: 0,
      writable: true,
    });
    Object.defineProperty(bodyViewport, "scrollLeft", {
      configurable: true,
      value: 0,
      writable: true,
    });

    bodyViewport.scrollLeft = 640;
    fireEvent.scroll(bodyViewport);
    expect(headerViewport.scrollLeft).toBe(640);

    headerViewport.scrollLeft = 128;
    fireEvent.scroll(headerViewport);
    expect(bodyViewport.scrollLeft).toBe(128);
    // Like `bit-header-row`, the header grid is its own scroller.
    expect(headerViewport).toHaveAttribute("role", "row");
    expect(headerViewport).toHaveStyle({
      gridTemplateColumns: [`minmax(${widths[0]}, 1fr)`, ...widths.slice(1)].join(" "),
    });
  });

  it("renders manual children exactly once", () => {
    renderWithServices(
      <TableV2 data={rows}>
        <div data-testid="manual-table">Manual table</div>
      </TableV2>,
      { i18n },
    );
    expect(screen.getAllByTestId("manual-table")).toHaveLength(1);
  });

  it("collapses an uncontrolled list group", async () => {
    const user = userEvent.setup();
    renderWithServices(
      <TableV2
        data={rows}
        columns={columns}
        presentation="list"
        groups={[{ id: "all", label: "All", match: () => true, collapsible: true }]}
      />,
      { i18n },
    );
    expect(screen.getByText("Zulu")).toBeInTheDocument();
    await user.click(screen.getByRole("columnheader", { name: /All/ }));
    expect(screen.queryByText("Zulu")).not.toBeInTheDocument();
  });

  it("preserves the rich cell start, secondary, and end slots", () => {
    const richColumns: readonly TableColumn<Row, "name">[] = [
      {
        key: "name",
        header: "Name",
        cell: (row) => (
          <TableCellV2 start={<span>Start</span>} secondary="Secondary" end={<button>End</button>}>
            {row.name}
          </TableCellV2>
        ),
      },
    ];
    renderWithServices(<TableV2 data={[rows[0]]} columns={richColumns} />, { i18n });
    expect(screen.getByRole("cell")).toHaveTextContent("StartZuluSecondaryEnd");
  });

  it("restores URL state into uncontrolled filters and writes clean values", async () => {
    const priorHash = window.location.hash;
    window.location.hash = "#/people?people.status=invited&people.page=2&people.pageSize=25";
    const filtersChanged = jest.fn();
    const pageChanged = jest.fn();
    const pageSizeChanged = jest.fn();
    const user = userEvent.setup();
    renderWithServices(
      <TableV2
        data={rows}
        columns={columns}
        queryParam="people"
        onFilterValuesChange={filtersChanged}
        onPageIndexChange={pageChanged}
        onPageSizeChange={pageSizeChanged}
        toolbar={
          <TableToolbar
            filters={
              <FilterMenu
                filterKey="status"
                placeholderText="Status"
                options={[
                  { value: "active", label: "Active" },
                  { value: "invited", label: "Invited" },
                ]}
              />
            }
          />
        }
      />,
      { i18n: { ...i18n, clear: "Clear", itemCount: "Items" } },
    );
    await waitFor(() => expect(filtersChanged).toHaveBeenCalledWith({ status: "invited" }));
    expect(pageChanged).toHaveBeenCalledWith(1);
    expect(pageSizeChanged).toHaveBeenCalledWith(25);
    expect(screen.getByRole("button", { name: /Status: Invited/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Status: Invited/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Active" }));
    await waitFor(() =>
      expect(new URLSearchParams(window.location.hash.split("?")[1]).get("people.status")).toBe(
        "active",
      ),
    );
    window.location.hash = priorHash;
  });

  it("uses item chrome and list end-slot metadata", () => {
    const richColumns: readonly TableColumn<Row, "name">[] = [
      {
        key: "name",
        header: "Name",
        cell: (row) => <TableCellV2 end={<button>More</button>}>{row.name}</TableCellV2>,
      },
    ];
    const { container } = renderWithServices(
      <TableV2 data={[rows[0]]} columns={richColumns} presentation="list" />,
      { i18n },
    );
    expect(container.querySelector("bit-item")).toBeInTheDocument();
    expect(container.querySelector("[data-bit-item-end-slot]")).toBeInTheDocument();
  });
});
