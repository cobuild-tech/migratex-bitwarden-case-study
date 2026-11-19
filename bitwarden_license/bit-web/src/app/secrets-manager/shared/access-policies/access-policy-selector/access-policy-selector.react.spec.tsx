import { fireEvent, screen, within } from "@testing-library/react";
import { createElement, useState } from "react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { AccessPolicySelector, AccessPolicySelectorProps } from "./access-policy-selector.react";
import { ApItemValueType } from "./models/ap-item-value.type";
import { ApItemViewType } from "./models/ap-item-view.type";
import { ApItemEnum } from "./models/enums/ap-item.enum";
import { ApPermissionEnum } from "./models/enums/ap-permission.enum";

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

const items: ApItemViewType[] = [
  {
    id: "group-2",
    type: ApItemEnum.Group,
    listName: "Zeta",
    labelName: "Zeta group",
    currentUserInGroup: true,
    readOnly: false,
  },
  {
    id: "user-1",
    type: ApItemEnum.User,
    listName: "Amy",
    labelName: "Amy",
    currentUser: true,
    readOnly: false,
  },
  {
    id: "group-1",
    type: ApItemEnum.Group,
    listName: "Alpha",
    labelName: "Locked group",
    permission: ApPermissionEnum.CanReadWrite,
    currentUserInGroup: false,
    readOnly: true,
  },
];

function Harness(
  props: Omit<AccessPolicySelectorProps, "value"> & { initial?: ApItemValueType[] },
) {
  const { initial = [], onChange, ...rest } = props;
  const [value, setValue] = useState(initial);
  return createElement(AccessPolicySelector, {
    ...rest,
    value,
    onChange: (next) => {
      setValue(next);
      onChange?.(next);
    },
  });
}

function setup(props: Partial<AccessPolicySelectorProps> & { initial?: ApItemValueType[] } = {}) {
  const onChange = jest.fn();
  const onBlur = jest.fn();
  renderWithServices(
    createElement(Harness, {
      items,
      label: "Grantees",
      hint: "Choose grantees",
      columnTitle: "Name",
      emptyMessage: "No access",
      onChange,
      onBlur,
      ...props,
    }),
    [],
  );
  return { onChange, onBlur };
}

const rows = () => screen.queryAllByTestId("access-policy-row");
const multiSelect = () =>
  document.querySelector<HTMLInputElement>("bit-multi-select input[role=combobox]")!;

function choose(name: RegExp, close = true) {
  fireEvent.mouseDown(multiSelect());
  fireEvent.click(
    screen
      .getAllByRole("option", { hidden: true })
      .find((option) => name.test(option.textContent ?? ""))!,
  );
  if (close) fireEvent.mouseDown(document.body);
}

describe("AccessPolicySelector", () => {
  it("shows the empty state and loading state", () => {
    const { unmount } = renderWithServices(
      createElement(AccessPolicySelector, {
        items: [],
        value: [],
        emptyMessage: "No access",
      }),
      [],
    );
    expect(screen.getByText("No access")).toBeTruthy();

    unmount();
    renderWithServices(
      createElement(AccessPolicySelector, {
        items: [],
        value: [],
        emptyMessage: "No access",
        loading: true,
      }),
      [],
    );
    expect(document.querySelector("bit-spinner")).toBeTruthy();
    expect(screen.queryByText("No access")).toBeNull();
  });

  it("keeps readonly rows selected, sorted, muted, and outside the emitted value", () => {
    const { onChange } = setup();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].className).toContain("tw-text-muted");
    expect(within(rows()[0]).getByText("canReadWrite")).toBeTruthy();
    expect(within(rows()[0]).queryByLabelText(/remove/)).toBeNull();

    choose(/Amy/);
    expect(onChange).toHaveBeenLastCalledWith([
      {
        id: "user-1",
        type: ApItemEnum.User,
        permission: ApPermissionEnum.CanRead,
        currentUser: true,
      },
    ]);
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Amy"),
      expect.stringContaining("Locked group"),
    ]);
  });

  it("adds group membership metadata and changes row permission", () => {
    const { onChange, onBlur } = setup();
    choose(/Zeta/);
    expect(onChange).toHaveBeenLastCalledWith([
      {
        id: "group-2",
        type: ApItemEnum.Group,
        permission: ApPermissionEnum.CanRead,
        currentUserInGroup: true,
      },
    ]);

    const editableRow = rows().find((row) => row.textContent?.includes("Zeta group"))!;
    fireEvent.mouseDown(editableRow.querySelector("bit-select input")!);
    fireEvent.click(screen.getByRole("option", { name: "canReadWrite", hidden: true }));
    expect(onChange).toHaveBeenLastCalledWith([
      {
        id: "group-2",
        type: ApItemEnum.Group,
        permission: ApPermissionEnum.CanReadWrite,
        currentUserInGroup: true,
      },
    ]);
    expect(onBlur).toHaveBeenCalled();
  });

  it("waits for Add in add-button mode and then clears the pending selection", () => {
    const { onChange } = setup({ addButtonMode: true });
    choose(/Amy/);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "add" }));
    expect(onChange).toHaveBeenCalledWith([
      {
        id: "user-1",
        type: ApItemEnum.User,
        permission: ApPermissionEnum.CanRead,
        currentUser: true,
      },
    ]);
    expect(multiSelect().value).toBe("");
  });

  it("removes editable rows and marks the control touched", () => {
    const { onChange, onBlur } = setup({
      initial: [
        {
          id: "user-1",
          type: ApItemEnum.User,
          permission: ApPermissionEnum.CanRead,
          currentUser: true,
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "remove Amy" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(onBlur).toHaveBeenCalled();
  });

  it("uses a static permission and disables all editing when requested", () => {
    const { onChange } = setup({
      disabled: true,
      staticPermission: ApPermissionEnum.CanReadWrite,
      initial: [
        {
          id: "user-1",
          type: ApItemEnum.User,
          permission: ApPermissionEnum.CanReadWrite,
        },
      ],
    });
    expect(screen.getAllByText("canReadWrite")).toHaveLength(2);
    expect(multiSelect().disabled).toBe(true);
    expect(screen.getByRole("button", { name: "remove Amy" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
