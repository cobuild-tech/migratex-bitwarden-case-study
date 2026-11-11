import { fireEvent, screen } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";
import { renderWithServices } from "../../billing/billing-test-utils";

import {
  CollectionAccessRestricted,
  CollectionAccessRestrictedProps,
} from "./collection-access-restricted";

/** `getByRole` needs a full `getComputedStyle`, which the web test setup stubs. */
const button = (name: string) => screen.queryByText(name)?.closest("button") ?? null;
const buttons = () => document.querySelectorAll("button");

function setup(props: CollectionAccessRestrictedProps = {}, vfo1 = false) {
  const onViewCollection = jest.fn();
  const result = renderWithServices(
    createElement(CollectionAccessRestricted, { onViewCollection, ...props }),
    [[ConfigService, { getFeatureFlag$: () => of(vfo1) }]],
  );
  return { ...result, onViewCollection };
}

describe("CollectionAccessRestricted", () => {
  it("shows the illustration and the no-permission title without a button by default", () => {
    const { container } = setup();

    expect(container.querySelector("bit-svg")).not.toBeNull();
    expect(screen.getByText("youDoNotHavePermissions")).toBeTruthy();
    expect(buttons()).toHaveLength(0);
  });

  it("opens the Info tab editable when the user can edit", () => {
    const { onViewCollection } = setup({ canEditCollection: true, canViewCollectionInfo: true });

    fireEvent.click(button("editCollection")!);

    expect(button("viewAccess")).toBeNull();
    expect(onViewCollection).toHaveBeenCalledWith({
      readonly: false,
      tab: CollectionDialogTabType.Info,
    });
  });

  it("opens the Access tab read-only when the user can only view", () => {
    const { onViewCollection } = setup({ canViewCollectionInfo: true });

    fireEvent.click(button("viewAccess")!);

    expect(onViewCollection).toHaveBeenCalledWith({
      readonly: true,
      tab: CollectionDialogTabType.Access,
    });
  });

  it("uses the shared-folder terms when the VFO1 flag is on", () => {
    setup({ canEditCollection: true }, true);

    expect(screen.getByText("youDoNotHavePermissionsSharedFolder")).toBeTruthy();
    expect(button("editSharedFolder")!).toBeTruthy();
  });

  it("uses the button icons from the Angular template", () => {
    const { container, unmount } = setup({ canEditCollection: true });
    expect(container.querySelector("button .bwi-pencil-square")).not.toBeNull();
    unmount();

    const viewOnly = setup({ canViewCollectionInfo: true });
    expect(viewOnly.container.querySelector("button .bwi-users")).not.toBeNull();
  });
});
