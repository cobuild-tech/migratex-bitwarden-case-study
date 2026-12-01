import { fireEvent, screen, within } from "@testing-library/react";
import { createElement, useState } from "react";
import { of } from "rxjs";

import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { renderWithServices } from "../../billing/billing-test-utils";

import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  AccessSelector,
  AccessSelectorProps,
  CollectionPermission,
  PermissionMode,
} from "./access-selector";

const members = [
  {
    id: "m-2",
    type: AccessItemType.Member,
    listName: "Zed (zed@x.com)",
    labelName: "Zed",
    email: "zed@x.com",
    role: 0,
    status: 2,
  },
  {
    id: "m-1",
    type: AccessItemType.Member,
    listName: "Amy (amy@x.com)",
    labelName: "Amy",
    email: "amy@x.com",
    role: 4,
    status: 0,
  },
] as AccessItemView[];

const collections = [
  { id: "c-1", type: AccessItemType.Collection, listName: "Beta", labelName: "Beta" },
  { id: "c-2", type: AccessItemType.Collection, listName: "Alpha", labelName: "Alpha" },
  {
    id: "c-ro",
    type: AccessItemType.Collection,
    listName: "Locked",
    labelName: "Locked",
    readonly: true,
    readonlyPermission: CollectionPermission.Manage,
  },
] as AccessItemView[];

/** Holds the value like a form control and records every emission. */
function Harness(props: Omit<AccessSelectorProps, "value"> & { initial?: AccessItemValue[] }) {
  const { initial = [], onChange, ...rest } = props;
  const [value, setValue] = useState<AccessItemValue[]>(initial);
  return createElement(AccessSelector, {
    ...rest,
    value,
    onChange: (v: AccessItemValue[]) => {
      setValue(v);
      onChange?.(v);
    },
  });
}

function setup(props: Partial<AccessSelectorProps> & { initial?: AccessItemValue[] } = {}) {
  const onChange = jest.fn();
  const onBlur = jest.fn();
  const result = renderWithServices(
    createElement(Harness, {
      items: members,
      emptySelectionText: "nothing",
      columnHeader: "header",
      onChange,
      onBlur,
      ...props,
    } as never),
    [[ConfigService, { getFeatureFlag$: () => of(false) }]],
  );
  return { ...result, onChange, onBlur };
}

const rows = () => screen.queryAllByTestId("access-selector-row");
const multiSelect = () =>
  document.querySelector<HTMLInputElement>("bit-multi-select input[role=combobox]")!;

function pick(name: RegExp) {
  fireEvent.mouseDown(multiSelect());
  fireEvent.click(
    screen.getAllByRole("option", { hidden: true }).find((o) => name.test(o.textContent ?? ""))!,
  );
  fireEvent.mouseDown(document.body);
}

describe("AccessSelector", () => {
  it("shows the empty row when nothing is selected", () => {
    setup();
    expect(rows()).toHaveLength(0);
    expect(screen.getByText("nothing")).toBeTruthy();
  });

  it("shows selected values as sorted rows and leaves the rest in the multi-select", () => {
    setup({
      initial: [
        { id: "m-2", type: AccessItemType.Member },
        { id: "m-1", type: AccessItemType.Member },
      ],
    });
    expect(rows().map((r) => r.querySelector("td")!.textContent)).toEqual([
      "Amy invited",
      "Zedzed@x.com",
    ]);
    fireEvent.mouseDown(multiSelect());
    expect(screen.getByText("multiSelectNotFound")).toBeTruthy();
  });

  it("emits { id, type } in sort order when items are confirmed in Hidden mode", () => {
    const { onChange } = setup({ initial: [{ id: "m-2", type: AccessItemType.Member }] });
    pick(/Amy/);
    expect(onChange).toHaveBeenLastCalledWith([
      { id: "m-1", type: AccessItemType.Member },
      { id: "m-2", type: AccessItemType.Member },
    ]);
    expect(rows()).toHaveLength(2);
  });

  it("emits a removal and marks the control touched", () => {
    const { onChange, onBlur } = setup({ initial: [{ id: "m-1", type: AccessItemType.Member }] });
    fireEvent.click(screen.getByLabelText("remove Amy"));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(onBlur).toHaveBeenCalled();
    expect(screen.getByText("nothing")).toBeTruthy();
  });

  it("shows member roles and the invited badge", () => {
    setup({
      showMemberRoles: true,
      initial: [
        { id: "m-1", type: AccessItemType.Member },
        { id: "m-2", type: AccessItemType.Member },
      ],
    });
    expect(screen.getByText("role")).toBeTruthy();
    expect(screen.getByText("custom")).toBeTruthy();
    expect(screen.getByText("owner")).toBeTruthy();
    expect(screen.getByText("invited")).toBeTruthy();
  });

  describe("Edit mode", () => {
    it("always shows readonly items with their permission label, and never emits them", () => {
      const { onChange } = setup({ items: collections, permissionMode: PermissionMode.Edit });
      expect(rows()).toHaveLength(1);
      expect(rows()[0].className).toContain("tw-text-muted");
      expect(within(rows()[0]).getByText("manageCollection")).toBeTruthy();
      expect(within(rows()[0]).queryByLabelText(/remove/)).toBeNull();

      pick(/Alpha/);
      expect(onChange).toHaveBeenLastCalledWith([
        { id: "c-2", type: AccessItemType.Collection, permission: CollectionPermission.View },
      ]);
    });

    it("emits permission values and keeps each row's permission", () => {
      const { onChange } = setup({
        items: collections,
        permissionMode: PermissionMode.Edit,
        initial: [
          { id: "c-1", type: AccessItemType.Collection, permission: CollectionPermission.Edit },
        ],
      });
      // The row's permission select (titled by `appA11yTitle`) shows its value.
      const rowSelect = document.querySelector('bit-select[title="Beta permission"]')!;
      expect(rowSelect.textContent).toContain("editItems");
      pick(/Alpha/);
      expect(onChange).toHaveBeenLastCalledWith([
        { id: "c-2", type: AccessItemType.Collection, permission: CollectionPermission.View },
        { id: "c-1", type: AccessItemType.Collection, permission: CollectionPermission.Edit },
      ]);
    });

    it("keeps each row's permission when the items list re-emits", () => {
      const onChange = jest.fn();
      /** Re-creates `items` on demand, like the async item streams the dialogs feed in. */
      function ReEmitting() {
        const [items, setItems] = useState(() => collections.map((c) => ({ ...c })));
        return createElement(
          "div",
          {},
          createElement(
            "button",
            { type: "button", onClick: () => setItems(collections.map((c) => ({ ...c }))) },
            "re-emit",
          ),
          createElement(Harness, {
            items,
            permissionMode: PermissionMode.Edit,
            emptySelectionText: "nothing",
            columnHeader: "header",
            onChange,
            initial: [
              {
                id: "c-1",
                type: AccessItemType.Collection,
                permission: CollectionPermission.Manage,
              },
            ],
          } as never),
        );
      }
      renderWithServices(createElement(ReEmitting), [
        [ConfigService, { getFeatureFlag$: () => of(false) }],
      ]);
      const rowSelect = () => document.querySelector('bit-select[title="Beta permission"]')!;
      expect(rowSelect().textContent).toContain("manageCollection");

      fireEvent.click(screen.getByText("re-emit"));

      expect(rowSelect().textContent).toContain("manageCollection");
      expect(onChange).not.toHaveBeenCalled();
    });

    it("adds new items with the selected initial permission", () => {
      const { onChange } = setup({
        items: collections,
        permissionMode: PermissionMode.Edit,
        initialPermission: CollectionPermission.Manage,
      });
      pick(/Beta/);
      expect(onChange).toHaveBeenLastCalledWith([
        { id: "c-1", type: AccessItemType.Collection, permission: CollectionPermission.Manage },
      ]);
    });

    it("hides the multi-select and remove buttons while disabled", () => {
      setup({
        items: collections,
        permissionMode: PermissionMode.Edit,
        disabled: true,
        initial: [
          { id: "c-1", type: AccessItemType.Collection, permission: CollectionPermission.Edit },
        ],
      });
      expect(document.querySelector("bit-multi-select")).toBeNull();
      expect(screen.queryByLabelText(/remove/)).toBeNull();
    });
  });

  it("renders the permission and group columns only when configured", () => {
    setup({ items: collections, permissionMode: PermissionMode.Hidden });
    expect(document.getElementById("permissionColHeading")).toBeNull();
    expect(document.getElementById("groupColHeading")).toBeNull();
  });
});
