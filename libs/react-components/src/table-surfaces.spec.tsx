import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { BulkActionsBar } from "./bulk-actions-bar/bulk-actions-bar";
import { FilterDivider, FilterMenu, FilterToggle } from "./filter-menu/filter-menu";
import { renderWithServices } from "./test-utils/render-with-services";
import { TableToolbar } from "./table/v2/table-toolbar";
import { TableV2 } from "./table/v2/table-v2";

const DIALOG_I18N = {
  filters: "Filters",
  filter: "Filter",
  close: "Close",
  done: "Done",
  back: "Back",
  clear: "Clear",
  clearAll: "Clear all",
  filtersSelected: "__$1__ selected",
  itemCount: "Items",
};

describe("table filters", () => {
  it("supports multi-select values and clearing", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    renderWithServices(
      <FilterMenu
        filterKey="type"
        placeholderText="Type"
        multiple
        options={[
          { value: "login", label: "Login" },
          { value: "card", label: "Card" },
        ]}
        onChange={changed}
      />,
      { i18n: { clear: "Clear" } },
    );
    await user.click(screen.getByRole("button", { name: "Type" }));
    await user.click(screen.getByRole("treeitem", { name: "Login" }));
    expect(changed).toHaveBeenLastCalledWith(["login"]);
    expect(screen.getByRole("treeitem", { name: "Login" })).toHaveAttribute("aria-checked", "true");
  });

  it("leaves a disabled toggle focusable and explains why", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    renderWithServices(
      <FilterToggle
        filterKey="favorite"
        label="Favorite"
        disabled
        disabledTooltip="Unavailable"
        onChange={changed}
      />,
    );
    const toggle = screen.getByRole("button", { name: "Favorite" });
    expect(toggle).toHaveAttribute("aria-disabled", "true");
    await user.click(toggle);
    expect(changed).not.toHaveBeenCalled();
  });

  it("expands nested options and selects the complete subtree", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    renderWithServices(
      <FilterMenu
        filterKey="folder"
        placeholderText="Folder"
        multiple
        options={[
          {
            value: "work",
            label: "Work",
            options: [{ value: "project", label: "Project" }],
          },
        ]}
        onChange={changed}
      />,
      { i18n: { clear: "Clear" } },
    );
    await user.click(screen.getByRole("button", { name: "Folder" }));
    expect(screen.queryByRole("treeitem", { name: "Project" })).not.toBeInTheDocument();
    // Like Angular, a click selects the whole subtree without expanding; ArrowRight expands.
    const work = screen.getByRole("treeitem", { name: /Work/ });
    await user.click(work);
    expect(changed).toHaveBeenLastCalledWith(["work", "project"]);
    expect(screen.queryByRole("treeitem", { name: "Project" })).not.toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(work).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("treeitem", { name: "Project" })).toBeInTheDocument();
  });

  it("swaps the chevron for a dismiss button while active, like bit-filter-menu", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    renderWithServices(
      <FilterMenu
        filterKey="type"
        placeholderText="Type"
        options={[{ value: "login", label: "Login" }]}
        onChange={changed}
      />,
      { i18n: { clear: "Clear", removeItem: "Remove __$1__" } },
    );
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Type" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Login" }));
    await user.click(screen.getByRole("button", { name: "Remove Type: Login" }));
    expect(changed).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
  });

  it("renders the divider as a vertical separator", () => {
    renderWithServices(<FilterDivider />);
    expect(screen.getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
  });

  it("closes after a single-select choice", async () => {
    const user = userEvent.setup();
    renderWithServices(
      <FilterMenu
        filterKey="type"
        placeholderText="Type"
        options={[{ value: "login", label: "Login" }]}
      />,
      { i18n: { clear: "Clear" } },
    );
    const trigger = screen.getByRole("button", { name: "Type" });
    await user.click(trigger);
    await user.click(screen.getByRole("menuitemradio", { name: "Login" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("drills into a filter's options page and keeps one uncontrolled instance", async () => {
    const user = userEvent.setup();
    renderWithServices(
      <TableV2
        data={[{ id: 1, type: "login" }]}
        columns={[{ key: "id", header: "Id", cell: (row) => row.id }]}
        filter={(row, values) => !values.type || row.type === values.type}
        toolbar={
          <TableToolbar
            collapsed
            filters={
              <>
                <FilterMenu
                  filterKey="type"
                  placeholderText="Type"
                  options={[{ value: "login", label: "Login" }]}
                />
                <FilterToggle filterKey="favorite" label="Favorite" />
              </>
            }
          />
        }
      />,
      { i18n: DIALOG_I18N },
    );
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const dialog = screen.getByRole("dialog", { name: "Filter" });
    await waitFor(() =>
      expect(within(dialog).getByRole("heading", { name: "Filter" })).toHaveFocus(),
    );

    await user.click(within(dialog).getByRole("button", { name: "Type" }));
    expect(screen.getByRole("dialog", { name: "Type" })).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("heading", { name: "Type" })).toHaveFocus(),
    );
    await user.click(within(dialog).getByRole("menuitemradio", { name: /Login/ }));
    expect(within(dialog).getByText("1 selected")).toBeInTheDocument();
    // The faceted count: rows matching with `type` pinned to the option.
    expect(within(dialog).getByRole("menuitemradio", { name: "Login 1" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Back" }));
    const typeRow = within(dialog).getByRole("button", { name: /Type: Login/ });
    await waitFor(() => expect(typeRow).toHaveFocus());

    // A toggle flips in place instead of drilling in.
    await user.click(within(dialog).getByRole("button", { name: "Favorite" }));
    expect(within(dialog).getByRole("button", { name: /Favorite/ })).toBeInTheDocument();
    expect(within(dialog).getByText("2 selected")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("button", { name: /Type: Login/ })).toBeInTheDocument();
  });

  it.each([
    [
      "Done",
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("button", { name: "Done" })),
    ],
    [
      "Close",
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("button", { name: "Close" })),
    ],
    ["Escape", async (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
  ])("restores focus to the responsive filter trigger after %s", async (_method, close) => {
    const user = userEvent.setup();
    renderWithServices(
      <TableToolbar collapsed filters={<FilterToggle filterKey="favorite" label="Favorite" />} />,
      { i18n: DIALOG_I18N },
    );
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Filter" })).toBeInTheDocument();
    await close(user);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("covers nested-tree navigation, selection, search recovery, and disabled states", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    const options = [
      {
        label: "Engineering",
        section: true,
        options: [
          {
            value: "platform",
            label: "Platform",
            options: [
              { value: "identity", label: "Identity" },
              { value: "clients", label: "Clients" },
            ],
          },
          { value: "security", label: "Security", disabled: true },
        ],
      },
      ...Array.from({ length: 8 }, (_, index) => ({
        value: `team-${index}`,
        label: `Team ${index}`,
      })),
    ];
    renderWithServices(
      <FilterMenu
        filterKey="team"
        placeholderText="Team"
        multiple
        options={options}
        defaultValue={["identity"]}
        onChange={changed}
      />,
      {
        i18n: {
          clear: "Clear",
          search: "Search",
          oneFilterResult: "One result",
          filterResults: "Results",
          noFiltersMatchTerm: "No matching filters",
          clearSearch: "Clear search",
        },
      },
    );
    await user.click(screen.getByRole("button", { name: /Team/ }));

    // The section's name carries its selected-descendant count, like Angular's berry.
    const section = screen.getByRole("treeitem", { name: "Engineering 1" });
    const parent = screen.getByRole("treeitem", { name: "Platform" });
    expect(section).toHaveAttribute("tabindex", "0");
    expect(parent).toHaveAttribute("aria-expanded", "false");
    expect(parent).toHaveAttribute("aria-checked", "mixed");
    expect(screen.getByRole("treeitem", { name: "Security" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    section.focus();
    await user.keyboard("{ArrowDown}{ArrowRight}");
    expect(parent).toHaveFocus();
    expect(parent).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{ArrowRight}");
    const identity = screen.getByRole("treeitem", { name: "Identity" });
    expect(identity).toHaveFocus();
    await user.keyboard(" ");
    expect(changed).toHaveBeenLastCalledWith([]);
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowLeft}");
    expect(parent).toHaveFocus();

    const search = screen.getByRole("searchbox", { name: "Search" });
    await user.clear(search);
    await user.type(search, "missing team");
    expect(screen.getByRole("status")).toHaveTextContent("No matching filters");
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("treeitem", { name: /^Engineering/ })).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: "Identity" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });
});

describe("bulk actions bar", () => {
  it("hides at zero, renders actions when selected, and clears", async () => {
    const user = userEvent.setup();
    const clear = jest.fn();
    const action = jest.fn();
    const { rerender } = renderWithServices(
      <BulkActionsBar
        selectedCount={0}
        onClear={clear}
        actions={[{ id: "delete", label: "Delete", icon: "bwi-trash", action }]}
      />,
      {
        i18n: {
          selectionCleared: "Cleared",
          selectedLowercase: "selected",
          clear: "Clear",
          bulkActionsBar: "Bulk actions",
          additionalActions: "Additional actions",
          bulkActionsBarAnnouncement: "Selected",
        },
      },
    );
    expect(screen.getByRole("toolbar", { hidden: true })).toHaveAttribute("aria-hidden", "true");
    rerender(
      <BulkActionsBar
        selectedCount={2}
        onClear={clear}
        actions={[{ id: "delete", label: "Delete", icon: "bwi-trash", action }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(action).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(clear).toHaveBeenCalled();
  });

  it("moves focus into and back out of the bar with Ctrl+B", async () => {
    const user = userEvent.setup();
    renderWithServices(
      <>
        <button>Before</button>
        <BulkActionsBar selectedCount={1} />
      </>,
      {
        i18n: {
          selectedLowercase: "selected",
          clear: "Clear",
          bulkActionsBar: "Bulk actions",
          additionalActions: "Additional actions",
          bulkActionsBarAnnouncement: "Selected",
        },
      },
    );
    screen.getByRole("button", { name: "Before" }).focus();
    await user.keyboard("{Control>}b{/Control}");
    expect(screen.getByRole("button", { name: "Clear" })).toHaveFocus();
    await user.keyboard("{Control>}b{/Control}");
    expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
  });

  it.each([
    ["macOS", { metaKey: true }],
    ["Windows", { ctrlKey: true }],
  ])("moves focus with the %s platform shortcut", (_platform, modifier) => {
    renderWithServices(
      <>
        <button>Before</button>
        <BulkActionsBar selectedCount={1} />
      </>,
      {
        i18n: {
          selectedLowercase: "selected",
          clear: "Clear",
          bulkActionsBar: "Bulk actions",
          additionalActions: "Additional actions",
          bulkActionsBarAnnouncement: "Selected",
        },
      },
    );
    screen.getByRole("button", { name: "Before" }).focus();
    fireEvent.keyDown(document, { key: "b", ...modifier });
    expect(screen.getByRole("button", { name: "Clear" })).toHaveFocus();
  });

  it("uses one roving tab stop and arrow-key navigation", async () => {
    const user = userEvent.setup();
    renderWithServices(
      <BulkActionsBar
        selectedCount={1}
        actions={[{ id: "delete", label: "Delete", icon: "bwi-trash", action: jest.fn() }]}
      />,
      {
        i18n: {
          selectedLowercase: "selected",
          clear: "Clear",
          bulkActionsBar: "Bulk actions",
          additionalActions: "Additional actions",
          bulkActionsBarAnnouncement: "Selected",
        },
      },
    );
    const clear = screen.getByRole("button", { name: "Clear" });
    const remove = screen.getByRole("button", { name: "Delete" });
    expect(clear).toHaveAttribute("tabindex", "0");
    expect(remove).toHaveAttribute("tabindex", "-1");
    clear.focus();
    await user.keyboard("{ArrowRight}");
    expect(remove).toHaveFocus();
    expect(remove).toHaveAttribute("tabindex", "0");
  });

  it("moves overflowed actions into the menu and repairs focus to Clear", async () => {
    const originalRect = Element.prototype.getBoundingClientRect;
    const originalClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      const width = this.hasAttribute("bitoverflowtrigger")
        ? 40
        : this.hasAttribute("bitoverflowitem")
          ? 80
          : 0;
      return {
        width,
        height: 20,
        top: 0,
        left: 0,
        right: width,
        bottom: 20,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
    Object.defineProperty(Element.prototype, "clientWidth", {
      configurable: true,
      get(this: Element) {
        return this.hasAttribute("bitoverflowlist") ? 210 : 0;
      },
    });
    const translations = {
      selectedLowercase: "selected",
      clear: "Clear",
      bulkActionsBar: "Bulk actions",
      additionalActions: "Additional actions",
      bulkActionsBarAnnouncement: "Selected",
    };
    const third = { id: "third", label: "Third", icon: "bwi-trash" as const, action: jest.fn() };
    const view = renderWithServices(<BulkActionsBar selectedCount={1} actions={[third]} />, {
      i18n: translations,
    });
    try {
      const thirdButton = screen.getByRole("button", { name: "Third" });
      thirdButton.focus();
      expect(thirdButton).toHaveFocus();
      view.rerender(
        <BulkActionsBar
          selectedCount={1}
          actions={[
            { id: "first", label: "First", icon: "bwi-edit", action: jest.fn() },
            { id: "second", label: "Second", icon: "bwi-clone", action: jest.fn() },
            third,
          ]}
        />,
      );

      await waitFor(() => expect(thirdButton).toHaveAttribute("hidden"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Clear" })).toHaveFocus());
      await userEvent.click(screen.getByRole("button", { name: "Additional actions" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "Third" }));
      expect(third.action).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      Element.prototype.getBoundingClientRect = originalRect;
      if (originalClientWidth) {
        Object.defineProperty(Element.prototype, "clientWidth", originalClientWidth);
      }
    }
  });
});
