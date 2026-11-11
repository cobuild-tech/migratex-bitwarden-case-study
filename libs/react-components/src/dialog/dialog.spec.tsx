import { act, fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject, firstValueFrom } from "rxjs";

import { renderWithServices } from "../test-utils/render-with-services";
import { Dialog } from "./dialog";
import { DialogScope, useDialogData, useDialogRef } from "./dialog-context";
import type { DialogRef } from "./dialog-ref";
import { DialogHost, ReactDialogService } from "./dialog-service";

function Content() {
  const data = useDialogData<{ animal: string }>();
  const ref = useDialogRef<string>();
  return (
    <Dialog
      title="Dialog Title"
      footer={<button onClick={() => void ref.close("saved")}>Save</button>}
    >
      Animal: {data.animal}
    </Dialog>
  );
}

describe("React dialogs", () => {
  let service: ReactDialogService;

  beforeEach(() => {
    service = new ReactDialogService();
  });

  function renderHost(unlocked$?: BehaviorSubject<boolean>) {
    return renderWithServices(<DialogHost service={service} unlocked$={unlocked$} />, {
      i18n: { close: "Close", back: "Back", loading: "Loading", yes: "Yes", no: "No" },
    });
  }

  it("opens content with data and resolves the closed observable with its result", async () => {
    renderHost();
    const ref = service.open<string, { animal: string }>(Content, { data: { animal: "panda" } });
    const result = firstValueFrom(ref.closed);

    expect(await screen.findByRole("dialog")).toHaveTextContent("Animal: panda");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await expect(result).resolves.toBe("saved");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("separates the title and subtitle with a space, in the heading and the dialog name", async () => {
    function WithSubtitle() {
      return <Dialog title="Edit member" subtitle="bob" />;
    }
    renderHost();
    service.open(WithSubtitle);

    const dialog = await screen.findByRole("dialog", { name: "Edit member bob" });
    expect(screen.getByRole("heading", { name: "Edit member bob" })).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
  });

  it("focuses the dialog header, not the first input, like Angular's autofocus fallback", async () => {
    function WithInput() {
      return (
        <Dialog title="Dialog Title">
          <input aria-label="name" />
        </Dialog>
      );
    }
    renderHost();
    service.open(WithInput);
    await screen.findByRole("dialog");
    await act(async () => {
      for (let i = 0; i < 3; i++)
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Dialog Title" }));
  });

  it("keeps focus an element inside the dialog already took (autoFocus)", async () => {
    function WithAutofocus() {
      return (
        <Dialog title="Dialog Title">
          <input aria-label="first" />
          <input aria-label="password" autoFocus />
        </Dialog>
      );
    }
    renderHost();
    service.open(WithAutofocus);
    await screen.findByRole("dialog");
    await act(async () => {
      for (let i = 0; i < 3; i++)
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "password" }));
  });

  it("focuses an appAutofocus field instead of the header when its own focus did not stick", async () => {
    function WithMarked() {
      return (
        <Dialog title="Dialog Title">
          <input aria-label="first" />
          <input aria-label="password" {...{ appautofocus: "" }} />
        </Dialog>
      );
    }
    renderHost();
    service.open(WithMarked);
    await screen.findByRole("dialog");
    await act(async () => {
      for (let i = 0; i < 3; i++)
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "password" }));
  });

  it("keeps a dialog open when an async close predicate rejects", async () => {
    renderHost();
    const ref = service.open(Content, {
      data: { animal: "panda" },
      closePredicate: async () => false,
    });

    await screen.findByRole("dialog");
    await act(async () => expect(await ref.close()).toEqual({ closed: false }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("replaces a drawer only when the previous stack permits closing", async () => {
    renderHost();
    const root = await service.openDrawer(Content, {
      data: { animal: "one" },
      closePredicate: async () => false,
    });
    root?.stack(Content, { data: { animal: "two" } });

    const replacement = await service.openDrawer(Content, { data: { animal: "three" } });

    expect(replacement).toBeUndefined();
    expect(screen.getByRole("dialog")).toHaveTextContent("Animal: one");
  });

  it("closes a drawer stack top-down and stops at disableClose", async () => {
    renderHost();
    const root = await service.openDrawer(Content, { data: { animal: "one" } });
    const middle = root?.stack(Content, { data: { animal: "two" } });
    middle?.stack(Content, { data: { animal: "three" } });
    if (middle) middle.disableClose = true;

    await expect(service.closeDrawers()).resolves.toBe(false);

    expect(service.getSnapshot().filter(({ ref }) => ref.isDrawer)).toHaveLength(2);
    expect(screen.getByRole("dialog")).toHaveTextContent("Animal: two");
  });

  it("does not allow a buried drawer ref to close", async () => {
    renderHost();
    const root = await service.openDrawer(Content, { data: { animal: "one" } });
    root?.stack(Content, { data: { animal: "two" } });

    await expect(root?.close()).resolves.toEqual({ closed: false });
    expect(service.getSnapshot().filter(({ ref }) => ref.isDrawer)).toHaveLength(2);
  });

  it("force-closes every drawer top-down, bypassing predicates", async () => {
    renderHost();
    const root = await service.openDrawer(Content, {
      data: { animal: "one" },
      closePredicate: async () => false,
    });
    root?.stack(Content, { data: { animal: "two" } });

    service.closeAll();

    expect(service.getSnapshot()).toHaveLength(0);
  });

  it("closes closeOnNavigation drawers for path changes but not query-only changes", async () => {
    const url$ = new BehaviorSubject("/vault?tab=one");
    renderWithServices(<DialogHost service={service} navigationUrl$={url$} />, {
      i18n: { close: "Close", back: "Back", loading: "Loading" },
    });
    await service.openDrawer(Content, {
      data: { animal: "panda" },
      closeOnNavigation: true,
    });

    act(() => url$.next("/vault?tab=two"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    act(() => url$.next("/settings"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("force-closes dialogs when authentication becomes locked", async () => {
    const status$ = new BehaviorSubject(true);
    renderHost(status$);
    service.open(Content, { data: { animal: "panda" }, disableClose: true });
    await screen.findByRole("dialog");

    act(() => status$.next(false));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("simple dialogs preserve the Angular default button labels", async () => {
    renderHost();
    const result = service.openSimpleDialog({
      title: "Delete?",
      content: "Really?",
      type: "danger",
    });

    fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
    await expect(result).resolves.toBe(true);
  });

  it("simple dialogs are named modal dialogs, like Angular's CDK container", async () => {
    renderHost();
    void service.openSimpleDialog({ title: "Delete?", content: "Really?", type: "danger" });

    const dialog = await screen.findByRole("dialog", { name: "Delete?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.closest(".tw-fixed.tw-inset-0")).toHaveClass("tw-items-center");
  });

  it("simple dialogs focus the first footer button, not the scrollable content", async () => {
    renderHost();
    void service.openSimpleDialog({
      title: "Discard edits",
      content: "Unsaved edits will be lost.",
      type: "warning",
      acceptButtonText: "Discard",
      cancelButtonText: "Back",
    });
    await screen.findByRole("dialog");
    await act(async () => {
      for (let i = 0; i < 3; i++)
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Discard" }));
  });

  describe("Escape, like bit-dialog's (keydown.esc) host listener", () => {
    function renderBridged(ref: Partial<DialogRef<unknown, unknown>>) {
      // As ReactDialogHostComponent renders it: a DialogScope with no React DialogHost wrapper.
      return renderWithServices(
        <DialogScope dialogRef={ref as DialogRef<unknown, unknown>} data={null}>
          <Dialog title="Drawer">
            <input aria-label="name" />
          </Dialog>
        </DialogScope>,
        { i18n: { close: "Close", back: "Back", loading: "Loading" } },
      );
    }

    it("closes only the top drawer when bridged", () => {
      const close = jest.fn(() => Promise.resolve(true));
      const closeAll = jest.fn();
      renderBridged({
        close,
        disableClose: false,
        isDrawer: true,
        ariaModal: false,
        closeAll,
      } as never);
      fireEvent.keyDown(screen.getByLabelText("name"), { key: "Escape" });
      expect(close).toHaveBeenCalledTimes(1);
      expect(closeAll).not.toHaveBeenCalled();
    });

    it("ignores Escape when disableClose is set", () => {
      const close = jest.fn(() => Promise.resolve(true));
      renderBridged({ close, disableClose: true, isDrawer: false, ariaModal: true } as never);
      fireEvent.keyDown(screen.getByLabelText("name"), { key: "Escape" });
      expect(close).not.toHaveBeenCalled();
    });

    it("closes a React-hosted dialog once, not again through the host wrapper", async () => {
      renderHost();
      const ref = service.open(Content, { data: { animal: "panda" } });
      const close = jest.spyOn(ref, "close");
      fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
      expect(close).toHaveBeenCalledTimes(1);
    });
  });
});
