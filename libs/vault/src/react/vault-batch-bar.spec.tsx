import { Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { of } from "rxjs";

import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { VaultBatchBarService } from "../services/vault-batch-bar.service";

import { buttonNamed, renderWithServices } from "./spec-kit";
import { VaultBatchBar } from "./vault-batch-bar";
import {
  splitBatchActions,
  VaultBatchPermissions,
  vaultBatchActions,
} from "./vault-batch-bar-data";

/**
 * The real `BulkActionsBar` (covered in react-components) needs `CSS.escape`, which this lib's jest
 * setup nulls out. A stub renders what the port hands it: count, Clear, primary and overflow.
 */
jest.mock("@bitwarden/react-components", () => {
  const actual = jest.requireActual("@bitwarden/react-components");
  type Action = { id: string; label: string; icon?: string; action: () => void };
  return {
    ...actual,
    BulkActionsBar: (props: {
      selectedCount: number;
      onClear: () => void;
      actions: Action[];
      additionalActions: Action[];
    }) => (
      <div>
        <span data-testid="count">{props.selectedCount}</span>
        <button type="button" onClick={props.onClear}>
          clear
        </button>
        <div data-testid="primary">
          {props.actions.map((a) => (
            <button key={a.id} type="button" data-icon={a.icon} onClick={a.action}>
              {a.label}
            </button>
          ))}
        </div>
        <div data-testid="overflow">
          {props.additionalActions.map((a) => (
            <button key={a.id} type="button" data-icon={a.icon} onClick={a.action}>
              {a.label}
            </button>
          ))}
        </div>
      </div>
    ),
  };
});

const none: VaultBatchPermissions = {
  canAddToFolder: false,
  canAssignToCollections: false,
  canEditCollectionAccess: false,
  canArchive: false,
  canUnarchive: false,
  canRestore: false,
  canDelete: false,
  inTrash: false,
};
const t = (key: string) => key;
const ids = (permissions: Partial<VaultBatchPermissions>) =>
  vaultBatchActions({ ...none, ...permissions }, t, false).map((a) => a.id);

describe("vaultBatchActions / splitBatchActions", () => {
  it("is empty when nothing is permitted", () => {
    expect(splitBatchActions(ids({}))).toEqual({ primary: [], overflow: [] });
  });

  it("keeps every action primary at the threshold (3)", () => {
    const all = ids({ canAddToFolder: true, canArchive: true, canDelete: true });
    expect(splitBatchActions(all)).toEqual({
      primary: ["addToFolder", "archive", "delete"],
      overflow: [],
    });
  });

  it.each([1, 2])("keeps all %i actions primary", (count) => {
    const all = ids({ canAddToFolder: true, canArchive: count > 1 });
    expect(splitBatchActions(all).primary).toHaveLength(count);
  });

  it("caps primary at 2 and overflows the rest past the threshold", () => {
    const four = ids({
      canAddToFolder: true,
      canAssignToCollections: true,
      canArchive: true,
      canDelete: true,
    });
    expect(splitBatchActions(four)).toEqual({
      primary: ["addToFolder", "assignToCollections"],
      overflow: ["archive", "delete"],
    });
  });

  it("orders all actions as the component does", () => {
    const all = ids({
      canAddToFolder: true,
      canAssignToCollections: true,
      canEditCollectionAccess: true,
      canArchive: true,
      canUnarchive: true,
      canRestore: true,
      canDelete: true,
    });
    expect(all).toEqual([
      "addToFolder",
      "assignToCollections",
      "editAccess",
      "archive",
      "unarchive",
      "restore",
      "delete",
    ]);
    expect(splitBatchActions(all).overflow).toHaveLength(5);
  });

  it.each([
    ["canAddToFolder", "bwi-folder", "addToFolder"],
    ["canAssignToCollections", "bwi-collection", "assignToCollections"],
    ["canEditCollectionAccess", "bwi-users", "editAccess"],
    ["canArchive", "bwi-archive", "archiveVerb"],
    ["canUnarchive", "bwi-unarchive", "unArchive"],
    ["canRestore", "bwi-undo", "restore"],
    ["canDelete", "bwi-trash", "delete"],
  ])("gives %s icon %s and label %s", (flag, icon, label) => {
    const [action] = vaultBatchActions({ ...none, [flag]: true }, t, false);
    expect(action).toMatchObject({ icon, label });
  });

  it("uses the VFO1 shared folder icon and label", () => {
    const [action] = vaultBatchActions({ ...none, canAssignToCollections: true }, t, true);
    expect(action).toMatchObject({ icon: "bwi-shared-folder", label: "addToSharedFolder" });
  });

  it("labels delete as permanent in the trash", () => {
    const [action] = vaultBatchActions({ ...none, canDelete: true, inTrash: true }, t, false);
    expect(action.label).toBe("permanentlyDelete");
  });
});

describe("VaultBatchBar", () => {
  const flags = {
    canAddToFolder: signal(false),
    canAssignToCollections: signal(false),
    canEditCollectionAccess: signal(false),
    canArchive: signal(false),
    canUnarchive: signal(false),
    canRestore: signal<boolean | undefined>(false),
    canDelete: signal<boolean | undefined>(false),
    inTrash: signal(false),
  };
  const selectedCount = signal(0);
  const service = {
    ...flags,
    selectedCount,
    clearSelection: jest.fn(),
    bulkMoveToFolder: jest.fn(),
    bulkAssignToCollections: jest.fn(),
    bulkEditCollectionAccess: jest.fn(),
    bulkArchive: jest.fn(),
    bulkUnarchive: jest.fn(),
    bulkRestore: jest.fn(),
    bulkDelete: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.values(flags).forEach((flag) => flag.set(false));
    selectedCount.set(2);
  });

  const render = () =>
    renderWithServices(<VaultBatchBar />, [
      [Injector, TestBed.inject(Injector)],
      [VaultBatchBarService, service],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
    ]);

  it("follows the service's selection count and permissions", () => {
    render();
    expect(screen.getByTestId("count").textContent).toBe("2");
    expect(screen.queryByText("addToFolder")).toBeNull();
    act(() => {
      flags.canAddToFolder.set(true);
      selectedCount.set(3);
      TestBed.tick();
    });
    expect(screen.getByTestId("count").textContent).toBe("3");
    expect(buttonNamed("addToFolder")).toBeTruthy();
  });

  it("hands the first two of more than three actions to the bar, the rest to its overflow", () => {
    flags.canAddToFolder.set(true);
    flags.canArchive.set(true);
    flags.canRestore.set(true);
    flags.canDelete.set(true);
    flags.inTrash.set(true);
    render();
    const labels = (id: string) =>
      Array.from(screen.getByTestId(id).querySelectorAll("button")).map((b) => b.textContent);
    expect(labels("primary")).toEqual(["addToFolder", "archiveVerb"]);
    expect(labels("overflow")).toEqual(["restore", "permanentlyDelete"]);
  });

  it("treats a pending restore/delete check as not permitted", () => {
    flags.canDelete.set(undefined);
    flags.canRestore.set(undefined);
    flags.canArchive.set(true);
    render();
    expect(() => buttonNamed("delete")).toThrow();
    expect(() => buttonNamed("restore")).toThrow();
  });

  it("clears through the service when the bar's Clear button is pressed", async () => {
    render();
    await userEvent.click(buttonNamed("clear"));
    expect(service.clearSelection).toHaveBeenCalled();
  });

  it.each([
    ["canAddToFolder", "addToFolder", "bulkMoveToFolder"],
    ["canAssignToCollections", "assignToCollections", "bulkAssignToCollections"],
    ["canEditCollectionAccess", "editAccess", "bulkEditCollectionAccess"],
    ["canArchive", "archiveVerb", "bulkArchive"],
    ["canUnarchive", "unArchive", "bulkUnarchive"],
    ["canRestore", "restore", "bulkRestore"],
    ["canDelete", "delete", "bulkDelete"],
  ] as const)("%s runs service.%s", async (flag, label, method) => {
    flags[flag].set(true);
    render();
    await userEvent.click(buttonNamed(label));
    expect(service[method]).toHaveBeenCalledTimes(1);
  });
});
