import { act, fireEvent } from "@testing-library/react";
import { BehaviorSubject, of } from "rxjs";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import {
  RestrictedCipherType,
  RestrictedItemTypesService,
} from "@bitwarden/common/vault/services/restricted-item-types.service";

import { AddItemDialog, AddItemGrid, NewCipherMenu, openAddItemDialog } from "./new-item-menu";
import {
  AddItemDialogResult,
  addItemDialogSize,
  addItemGridItems,
  AddItemGridResult,
  isOnlyCollectionCreation,
  newCipherButtonLabelKey,
  newCipherMenuItems,
} from "./new-item-menu-data";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";

const restrict = (...types: CipherType[]): RestrictedCipherType[] =>
  types.map((cipherType) => ({ cipherType, allowViewOrgIds: [] }));

const all = {
  canCreateCipher: true,
  canCreateFolder: false,
  canCreateCollection: false,
  canCreateSshKey: true,
};

describe("new-item-menu-data", () => {
  describe("addItemGridItems (AddItemGridComponent spec)", () => {
    const labels = (p: Partial<typeof all>, r: RestrictedCipherType[] = [], vfo1 = false) =>
      addItemGridItems({ ...all, ...p }, r, vfo1).map((i) => i.labelKey);

    it("renders all cipher types when unrestricted and canCreateSshKey=true", () => {
      expect(labels({})).toEqual([
        "typeLogin",
        "typeCard",
        "typeBankAccount",
        "typeIdentity",
        "typeDriversLicense",
        "typePassport",
        "typeSecureNote",
        "typeSshKey",
      ]);
    });

    it("hides SSH key when canCreateSshKey=false", () => {
      expect(labels({ canCreateSshKey: false })).not.toContain("typeSshKey");
    });

    it("hides all cipher types when canCreateCipher=false", () => {
      expect(
        labels({ canCreateCipher: false, canCreateFolder: true, canCreateCollection: true }),
      ).toEqual(["folder", "collection"]);
    });

    it("shows / hides folder and collection", () => {
      expect(labels({ canCreateFolder: true })).toContain("folder");
      expect(labels({})).not.toContain("folder");
      expect(labels({ canCreateCollection: true })).toContain("collection");
      expect(labels({})).not.toContain("collection");
    });

    it("labels the collection tile as a shared folder with VFO1", () => {
      const l = labels({ canCreateCollection: true }, [], true);
      expect(l).toContain("sharedFolder");
      expect(l).not.toContain("collection");
    });

    it("excludes restricted cipher types", () => {
      expect(labels({}, restrict(CipherType.Login))).not.toContain("typeLogin");
    });

    it("maps each tile to its result", () => {
      const items = addItemGridItems(
        { ...all, canCreateFolder: true, canCreateCollection: true },
        [],
        false,
      );
      expect(items.find((i) => i.labelKey === "typeLogin")!.result).toEqual({
        result: AddItemGridResult.Cipher,
        cipherType: CipherType.Login,
      });
      expect(items.find((i) => i.labelKey === "folder")!.result).toEqual({
        result: AddItemGridResult.Folder,
      });
      expect(items.find((i) => i.labelKey === "collection")!.result).toEqual({
        result: AddItemGridResult.Collection,
      });
      expect(items.find((i) => i.labelKey === "typeLogin")!.icon).toBe("bwi-lock");
    });
  });

  it("dialog size is large at 6+ items", () => {
    expect(addItemDialogSize(6)).toBe("large");
    expect(addItemDialogSize(5)).toBe("default");
  });

  it("menu items: legacy list, ssh and restriction filters, none without canCreateCipher", () => {
    expect(newCipherMenuItems([], true, true).map((i) => i.type)).toEqual([
      CipherType.Login,
      CipherType.Card,
      CipherType.Identity,
      CipherType.SecureNote,
      CipherType.SshKey,
    ]);
    expect(newCipherMenuItems(restrict(CipherType.Card), true, false).map((i) => i.type)).toEqual([
      CipherType.Login,
      CipherType.Identity,
      CipherType.SecureNote,
    ]);
    expect(newCipherMenuItems([], false, true)).toEqual([]);
  });

  it("button label and collection-only rule", () => {
    const only = { canCreateCipher: false, canCreateFolder: false, canCreateCollection: true };
    expect(isOnlyCollectionCreation(only)).toBe(true);
    expect(newCipherButtonLabelKey(only, "primary", false)).toBe("addCollection");
    expect(newCipherButtonLabelKey(only, "primary", true)).toBe("addSharedFolder");
    const p = { ...only, canCreateCipher: true };
    expect(isOnlyCollectionCreation(p)).toBe(false);
    expect(newCipherButtonLabelKey(p, "primary", false)).toBe("add");
    expect(newCipherButtonLabelKey(p, "secondary", false)).toBe("addItem");
  });
});

describe("React new item flow", () => {
  let restricted$: BehaviorSubject<RestrictedCipherType[]>;
  let flags: Partial<Record<FeatureFlag, boolean>>;

  beforeEach(() => {
    restricted$ = new BehaviorSubject<RestrictedCipherType[]>([]);
    flags = {};
  });

  const services = (): Array<[unknown, unknown]> => [
    [RestrictedItemTypesService, { restricted$ }],
    [ConfigService, { getFeatureFlag$: (f: FeatureFlag) => of(flags[f] ?? false) }],
  ];

  describe("NewCipherMenu", () => {
    it("renders nothing when nothing can be created", () => {
      const { container } = renderWithServices(<NewCipherMenu />, services());
      expect(container.querySelector("button")).toBeNull();
    });

    it.each([false, true])(
      "renders inside a coachmark anchor without an update loop (open=%s)",
      async (open) => {
        // A fresh coachmark object each render, as useCoachmarkAnchor returns it.
        function Host() {
          const coachmark = {
            open,
            popover: <div>tour step</div>,
            onOpenChange: () => {},
            position: "below-center" as never,
          };
          return <NewCipherMenu canCreateCipher canCreateFolder coachmark={coachmark} />;
        }
        renderWithServices(<Host />, services());
        await act(async () => {});
        expect(document.body.textContent?.includes("tour step")).toBe(open);
        // The menu still opens from the anchored button.
        await act(async () => fireEvent.click(buttonNamed("add")));
        expect(buttonNamed("typeLogin")).toBeTruthy();
      },
    );

    it("legacy dropdown lists the allowed types and emits cipherAdded", async () => {
      const onCipherAdded = jest.fn();
      const onFolderAdded = jest.fn();
      restricted$.next(restrict(CipherType.Card));
      renderWithServices(
        <NewCipherMenu
          canCreateCipher
          canCreateFolder
          onCipherAdded={onCipherAdded}
          onFolderAdded={onFolderAdded}
        />,
        services(),
      );
      const trigger = buttonNamed("add");
      expect(trigger.id).toBe("newItemDropdown");
      await act(async () => fireEvent.click(trigger));
      expect(buttonsNamed("typeCard")).toHaveLength(0);
      expect(buttonsNamed("typeSshKey")).toHaveLength(0);
      fireEvent.click(buttonNamed("typeLogin"));
      expect(onCipherAdded).toHaveBeenCalledWith(CipherType.Login);
      await act(async () => fireEvent.click(buttonNamed("add")));
      fireEvent.click(buttonNamed("folder"));
      expect(onFolderAdded).toHaveBeenCalled();
    });

    it("collection-only shortcut emits collectionAdded without a menu", async () => {
      const onCollectionAdded = jest.fn();
      renderWithServices(
        <NewCipherMenu canCreateCollection onCollectionAdded={onCollectionAdded} />,
        services(),
      );
      await act(async () => fireEvent.click(buttonNamed("addCollection")));
      expect(onCollectionAdded).toHaveBeenCalledTimes(1);
      expect(document.querySelector("[bitmenuitem]")).toBeNull();
    });

    it("PM32009NewItemTypes: a plain button that emits onAddItemDialog", async () => {
      flags[FeatureFlag.PM32009NewItemTypes] = true;
      const onAddItemDialog = jest.fn();
      renderWithServices(
        <NewCipherMenu canCreateCipher onAddItemDialog={onAddItemDialog} id="custom" />,
        services(),
      );
      const button = buttonNamed("add");
      expect(button.id).toBe("custom");
      await act(async () => fireEvent.click(button));
      expect(onAddItemDialog).toHaveBeenCalled();
      expect(document.querySelector("[bitmenuitem]")).toBeNull();
    });

    it("is disabled while the organization is suspended", () => {
      renderWithServices(<NewCipherMenu canCreateCipher disabled />, services());
      const button = buttonNamed("add");
      expect(button.disabled || button.getAttribute("aria-disabled") === "true").toBe(true);
    });
  });

  describe("AddItemGrid / AddItemDialog", () => {
    it("emits the selected tile", () => {
      const onItemSelected = jest.fn();
      renderWithServices(
        <AddItemGrid canCreateFolder onItemSelected={onItemSelected} />,
        services(),
      );
      fireEvent.click(document.querySelector("button")!);
      expect(onItemSelected).toHaveBeenCalledWith({
        result: AddItemGridResult.Cipher,
        cipherType: CipherType.Login,
      });
    });

    it("closes the dialog with the selection", () => {
      const { close } = renderWithServices(<AddItemDialog />, services(), {
        dialogData: { canCreateFolder: true, canCreateCollection: false, canCreateSshKey: false },
      });
      const folder = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("folderSubtitle"),
      )!;
      fireEvent.click(folder);
      expect(close).toHaveBeenCalledWith({ result: AddItemDialogResult.Folder });
    });

    it("open() passes the data through", () => {
      const open = jest.fn();
      const data = { canCreateFolder: true, canCreateCollection: true, canCreateSshKey: false };
      openAddItemDialog({ open } as never, data);
      expect(open).toHaveBeenCalledWith(AddItemDialog, { data });
    });
  });
});
