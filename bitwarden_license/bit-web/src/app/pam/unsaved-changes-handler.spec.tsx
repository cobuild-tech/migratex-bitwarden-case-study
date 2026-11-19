import { renderHook } from "@testing-library/react";

import { registerUnsavedChangesHandler, unsavedChangesHandler } from "./unsaved-changes-handler";
import { useUnsavedChanges } from "./use-unsaved-changes.react";

describe("unsaved changes React handler", () => {
  it("registers the active check and removes it on unmount", () => {
    const view = renderHook(({ dirty }: { dirty: boolean }) => useUnsavedChanges(() => dirty), {
      initialProps: { dirty: false },
    });

    expect(unsavedChangesHandler()?.()).toBe(false);
    view.rerender({ dirty: true });
    expect(unsavedChangesHandler()?.()).toBe(true);

    view.unmount();
    expect(unsavedChangesHandler()).toBeNull();
  });

  it("does not let an older cleanup remove a newer page's handler", () => {
    const releaseOld = registerUnsavedChangesHandler(() => false);
    const newer = () => true;
    const releaseNew = registerUnsavedChangesHandler(newer);

    releaseOld();
    expect(unsavedChangesHandler()).toBe(newer);

    releaseNew();
    expect(unsavedChangesHandler()).toBeNull();
  });
});
