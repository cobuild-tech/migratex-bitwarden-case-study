import { fireEvent, screen } from "@testing-library/react";

import { FormField } from "../form-field/form-field";
import { Label } from "../form-control/label";
import { renderWithServices } from "../test-utils/render-with-services";

import { MultiSelect, SelectItemView } from "./multi-select";
import { Select, SelectOption, SelectOptionValue } from "./select";

const i18n = {
  selectPlaceholder: "-- Select --",
  multiSelectPlaceholder: "-- Type to Filter --",
  multiSelectLoading: "Retrieving options...",
  multiSelectNotFound: "No items found",
  multiSelectClearAll: "Clear all",
  removeItem: "remove item",
  required: "required",
};

const fruit: SelectOptionValue<string>[] = [
  { value: "apple", label: "Apple", iconTile: { icon: "bwi-star", variant: "teal" } },
  { value: "pear", label: "Pear", icon: "bwi-key", description: "Green fruit" },
  { value: "banana", label: "Banana", disabled: true, metaData: "Unavailable" },
];

describe("Select (ported from select.component.spec.ts)", () => {
  it("updates the displayed option when items arrive after the value", () => {
    const { rerender } = renderWithServices(<Select value="apple" items={[]} />, { i18n });
    expect(screen.queryByTestId("bit-select-value")).toBeNull();
    rerender(<Select value="apple" items={fruit} />);
    expect(screen.getByTestId("bit-select-value")).toHaveTextContent("Apple");
  });

  it("associates the form-field label with the internal search input", () => {
    renderWithServices(
      <FormField label={<Label>Fruit</Label>}>
        <Select items={fruit} />
      </FormField>,
      { i18n },
    );
    // As in Angular: the label names the search input; the shown value sits on the host.
    const input = screen.getByRole("combobox", { name: "Fruit" });
    expect(input.id).toMatch(/-search$/);
    expect(document.querySelector("bit-select")).toHaveAttribute("aria-label", "-- Select --");
    expect(screen.getByText("Fruit").closest("label")).toHaveAttribute("for", input.id);
    expect(input.id).not.toBe(document.querySelector("bit-select")?.id);
  });

  it("follows the disabled input on both the host and inner input", () => {
    const { rerender } = renderWithServices(<Select items={fruit} />, { i18n });
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(document.querySelector("bit-select")).not.toHaveAttribute("disabled");
    rerender(<Select items={fruit} disabled />);
    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(document.querySelector("bit-select")).toHaveAttribute("disabled");
  });

  it("searches, skips disabled options, selects a value, and emits close", () => {
    const onChange = jest.fn();
    const onClosed = jest.fn();
    renderWithServices(<Select items={fruit} onChange={onChange} onClosed={onClosed} />, { i18n });
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "pear" } });
    expect(screen.getByRole("option", { name: /Pear/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Apple/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Pear/ }));
    expect(onChange).toHaveBeenCalledWith("pear");
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("bit-select-value")).toHaveTextContent("Pear");
  });

  it("closes and stops an unmodified Escape while open", () => {
    const outer = jest.fn();
    const onClosed = jest.fn();
    renderWithServices(
      <div onKeyDown={outer}>
        <Select items={fruit} onClosed={onClosed} />
      </div>,
      { i18n },
    );
    const input = screen.getByRole("combobox");
    fireEvent.mouseDown(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(outer).not.toHaveBeenCalled();
    expect(onClosed).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("maps declarative option children, preferring icon tiles", () => {
    renderWithServices(
      <Select defaultValue="apple">
        <SelectOption value="apple" label="Apple" icon="bwi-key" iconTile={{ icon: "bwi-star" }} />
      </Select>,
      { i18n },
    );
    expect(document.querySelector("bit-select bit-icon-tile")).not.toBeNull();
    expect(document.querySelector("bit-select > div > bit-icon")).toBeNull();
  });
});

const multiItems: SelectItemView[] = [
  {
    id: "1",
    listName: "Group 1",
    labelName: "Group 1",
    icon: "bwi-family",
    parentGrouping: "Groups",
  },
  {
    id: "2",
    listName: "Jane Smith",
    labelName: "Jane",
    icon: "bwi-user",
    parentGrouping: "Members",
  },
];

describe("MultiSelect (characterization of multi-select.component.ts)", () => {
  it("changes immediately and confirms the current selection only when closed", () => {
    const onChange = jest.fn();
    const onItemsConfirmed = jest.fn();
    renderWithServices(
      <MultiSelect
        baseItems={multiItems}
        onChange={onChange}
        onItemsConfirmed={onItemsConfirmed}
      />,
      { i18n },
    );
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: /Group 1/ }));
    expect(onChange).toHaveBeenCalledWith([multiItems[0]]);
    expect(onItemsConfirmed).not.toHaveBeenCalled();
    fireEvent.mouseDown(document.body);
    expect(onItemsConfirmed).toHaveBeenCalledWith([multiItems[0]]);
  });

  it("renders groups, selected checkmarks and dismissible chips", () => {
    renderWithServices(<MultiSelect baseItems={multiItems} defaultValue={[multiItems[0]]} />, {
      i18n,
    });
    expect(screen.getByText("Group 1")).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("combobox"));
    expect(screen.getByText("Groups")).toBeVisible();
    expect(screen.getByText("Members")).toBeVisible();
    expect(screen.getByRole("option", { name: /Group 1/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: /remove item/i }));
    expect(document.querySelector("bit-chip")).toBeNull();
  });

  it("Escape clears the draft, closes, stops propagation, and does not notify the form", () => {
    const onChange = jest.fn();
    const outer = jest.fn();
    renderWithServices(
      <div onKeyDown={outer}>
        <MultiSelect baseItems={multiItems} defaultValue={[multiItems[0]]} onChange={onChange} />
      </div>,
      { i18n },
    );
    const input = screen.getByRole("combobox");
    fireEvent.mouseDown(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.querySelector("bit-chip")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it("removeSelectedItems filters the base list after confirmation", () => {
    const onBaseItemsChange = jest.fn();
    renderWithServices(
      <MultiSelect
        baseItems={multiItems}
        defaultValue={[multiItems[0]]}
        removeSelectedItems
        onBaseItemsChange={onBaseItemsChange}
      />,
      { i18n },
    );
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.mouseDown(document.body);
    expect(onBaseItemsChange).toHaveBeenCalledWith([multiItems[1]]);
  });

  it("shows localized loading and empty states", () => {
    const { rerender } = renderWithServices(<MultiSelect baseItems={[]} loading />, { i18n });
    fireEvent.mouseDown(screen.getByRole("combobox"));
    expect(screen.getByText("Retrieving options...")).toBeVisible();
    rerender(<MultiSelect baseItems={[]} />);
    expect(screen.getByText("No items found")).toBeVisible();
  });

  it("Backspace removes the last chip and notifies the form when search is empty", () => {
    const onChange = jest.fn();
    renderWithServices(
      <MultiSelect baseItems={multiItems} defaultValue={multiItems} onChange={onChange} />,
      { i18n },
    );
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Backspace" });
    expect(onChange).toHaveBeenCalledWith([multiItems[0]]);
  });
});
