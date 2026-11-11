import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { Badge } from "./badge/badge";
import { BadgeGroup } from "./badge-group/badge-group";
import { ChipFilter, ChipFilterOption } from "./chips/chip-filter";
import { ChipGroup, ChipGroupItem } from "./chips/chip-group";
import { CopyClick, CopyClickListener } from "./copy-click/copy-click";
import { IconButton } from "./icon-button/icon-button";
import { pack } from "./overflow-list/pack";
import { useOverflowList } from "./overflow-list/use-overflow-list";
import {
  Popover,
  PopoverAnchor,
  PopoverPanel,
  PopoverTrigger,
  usePopover,
} from "./popover/popover";
import { spotlight } from "./popover/spotlight";
import { renderWithServices } from "./test-utils/render-with-services";
import { calculateToastTimeout, Toast } from "./toast/toast";
import { ReactToastService, ToastContainer, ToastService } from "./toast/toast-service";
import { TOOLTIP_DELAY_MS } from "./tooltip/tooltip";

const i18n = {
  close: "Close",
  loading: "Loading",
  success: "Success",
  error: "Error",
  info: "Info",
  warning: "Warning",
  copySuccessful: "copySuccessful",
  valueCopied: "valueCopied __$1__",
  removeItem: "Remove __$1__",
  backTo: "Back to __$1__",
  viewItemsIn: "View items in __$1__",
  showMore: "Show more",
  showMoreCount: "Show more",
};

const overlayText = () => document.querySelector(".cdk-overlay-container")?.textContent ?? "";

afterEach(() => {
  document.querySelectorAll(".cdk-overlay-container").forEach((el) => el.remove());
});

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

describe("Popover", () => {
  function HookPopover({
    anchor,
    open,
    onClose,
  }: {
    anchor: HTMLElement | null;
    open: boolean;
    onClose: () => void;
  }) {
    return usePopover(anchor, <Popover title="Help">Popover content</Popover>, open, onClose);
  }

  function Host({ shown = true }: { shown?: boolean }) {
    const [open, setOpen] = useState(false);
    return shown ? (
      <PopoverTrigger
        open={open}
        onOpenChange={setOpen}
        popover={<Popover title="Help">Popover content</Popover>}
      >
        <button type="button">Open</button>
      </PopoverTrigger>
    ) : null;
  }

  it("opens on click, with aria-expanded, and closes with the close button", async () => {
    renderWithServices(<Host />, { i18n });
    const trigger = screen.getByText("Open");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Help");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(overlayText()).not.toContain("Popover content");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on Escape and on a backdrop click", async () => {
    renderWithServices(<Host />, { i18n });
    fireEvent.click(screen.getByText("Open"));
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    const escape = fireEvent.keyDown(document.body, { key: "Escape" });
    expect(escape).toBe(false);
    expect(overlayText()).not.toContain("Popover content");

    fireEvent.click(screen.getByText("Open"));
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    fireEvent.click(document.querySelector(".cdk-overlay-backdrop")!);
    expect(overlayText()).not.toContain("Popover content");
  });

  it("is removed when its anchor goes away", async () => {
    const { rerender } = renderWithServices(<Host />, { i18n });
    fireEvent.click(screen.getByText("Open"));
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    rerender(<Host shown={false} />);
    expect(overlayText()).not.toContain("Popover content");
  });

  it("uses the chosen position's panel classes", async () => {
    renderWithServices(
      <PopoverAnchor
        open
        onOpenChange={() => {}}
        position="below-center"
        popover={<PopoverPanel accessibleName="Panel">Panel content</PopoverPanel>}
      >
        <button type="button">Anchor</button>
      </PopoverAnchor>,
      { i18n },
    );
    await waitFor(() => expect(overlayText()).toContain("Panel content"));
    // jsdom has no layout, so every position fits; the preferred one wins.
    expect(document.querySelector(".cdk-overlay-pane")).toHaveClass(
      "bit-popover-below",
      "bit-popover-below-center",
    );
    expect(document.querySelector("[cdkfocusinitial]")).toHaveAttribute("tabindex", "0");
  });

  it("waits for a late anchor and preserves open state while detached", async () => {
    const onClose = jest.fn();
    const anchor = document.body.appendChild(document.createElement("button"));
    const view = renderWithServices(<HookPopover anchor={null} open onClose={onClose} />, { i18n });
    expect(overlayText()).not.toContain("Popover content");

    view.rerender(<HookPopover anchor={anchor} open onClose={onClose} />);
    await waitFor(() => expect(overlayText()).toContain("Popover content"));

    view.rerender(<HookPopover anchor={null} open onClose={onClose} />);
    expect(overlayText()).not.toContain("Popover content");
    expect(onClose).not.toHaveBeenCalled();

    view.rerender(<HookPopover anchor={anchor} open onClose={onClose} />);
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    anchor.remove();
  });

  it("closes exactly once and removes the overlay when its owner unmounts", async () => {
    const onClose = jest.fn();
    const anchor = document.body.appendChild(document.createElement("button"));
    const view = renderWithServices(<HookPopover anchor={anchor} open onClose={onClose} />, {
      i18n,
    });
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    view.rerender(<HookPopover anchor={anchor} open onClose={onClose} />);
    await waitFor(() => expect(overlayText()).toContain("Popover content"));
    view.unmount();
    expect(overlayText()).not.toContain("Popover content");
    anchor.remove();
  });
});

describe("Spotlight (ported from spotlight.service.spec.ts)", () => {
  let target: HTMLElement;
  const backdrop = () => document.querySelector(".bit-spotlight-backdrop");

  beforeEach(() => {
    jest.useFakeTimers();
    target = document.body.appendChild(document.createElement("button"));
    target.scrollIntoView = jest.fn();
  });

  afterEach(() => {
    spotlight.hideSpotlight();
    jest.advanceTimersByTime(100);
    jest.useRealTimers();
    target.remove();
  });

  it("blocks clicks with an overlay backdrop while shown", () => {
    spotlight.showSpotlight(target);
    expect(backdrop()).not.toBeNull();
    expect(backdrop()?.classList).not.toContain("cdk-overlay-transparent-backdrop");
  });

  it("removes the backdrop once the hide delay passes", () => {
    spotlight.showSpotlight(target);
    spotlight.hideSpotlight();
    expect(backdrop()).not.toBeNull();
    jest.advanceTimersByTime(100);
    expect(backdrop()).toBeNull();
  });

  it("keeps one backdrop when moving to a new target", () => {
    const next = document.body.appendChild(document.createElement("button"));
    next.scrollIntoView = jest.fn();
    spotlight.showSpotlight(target);
    spotlight.showSpotlight(next);
    expect(document.querySelectorAll(".bit-spotlight-backdrop")).toHaveLength(1);
    next.remove();
  });

  it("refreshes when the target moves without resizing", () => {
    const moveTarget = (top: number) =>
      jest
        .spyOn(target, "getBoundingClientRect")
        .mockReturnValue({ left: 0, top, width: 10, height: 10 } as DOMRect);
    moveTarget(0);
    const moved = jest.fn();
    const stop = spotlight.onMoved(moved);
    spotlight.showSpotlight(target);
    jest.advanceTimersToNextFrame();
    expect(moved).not.toHaveBeenCalled();
    moveTarget(100);
    jest.advanceTimersToNextFrame();
    expect(moved).toHaveBeenCalledTimes(1);
    stop();
  });

  it("resolves to the inner target with data-spotlight-host", () => {
    const inner = target.appendChild(document.createElement("span"));
    inner.setAttribute("data-spotlight-target", "");
    inner.scrollIntoView = jest.fn();
    target.setAttribute("data-spotlight-host", "");
    spotlight.showSpotlight(target);
    expect(inner.scrollIntoView).toHaveBeenCalled();
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it("ignores an inner target without data-spotlight-host", () => {
    const inner = target.appendChild(document.createElement("span"));
    inner.setAttribute("data-spotlight-target", "");
    inner.scrollIntoView = jest.fn();
    spotlight.showSpotlight(target);
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(inner.scrollIntoView).not.toHaveBeenCalled();
  });

  it("stops scheduling frames after the spotlight is hidden", () => {
    const schedule = jest.spyOn(window, "requestAnimationFrame");
    spotlight.showSpotlight(target);
    expect(schedule).toHaveBeenCalled();
    spotlight.hideSpotlight();
    jest.advanceTimersByTime(100);
    schedule.mockClear();
    jest.advanceTimersToNextFrame();
    expect(schedule).not.toHaveBeenCalled();
  });
});

describe("Toast", () => {
  it("default timer (ported from toast.spec.ts): minimum 5000ms", () => {
    expect(calculateToastTimeout("")).toBe(5000);
    expect(calculateToastTimeout([""])).toBe(5000);
    expect(calculateToastTimeout(" ")).toBe(5000);
  });

  it("default timer: an extra second for each 120 words", () => {
    expect(calculateToastTimeout("foo ".repeat(119))).toBe(5000);
    expect(calculateToastTimeout("foo ".repeat(120))).toBe(6000);
    expect(calculateToastTimeout("foo ".repeat(240))).toBe(7000);
    expect(calculateToastTimeout(["foo ".repeat(120), " \n foo ".repeat(120)])).toBe(7000);
  });

  it("renders title, paragraphs, the variant for screen readers, and an alert role for errors", () => {
    const onClose = jest.fn();
    renderWithServices(
      <Toast
        variant="error"
        title="Oops"
        message={["One", "Two"]}
        progressWidth={40}
        onClose={onClose}
      />,
      { i18n },
    );
    expect(screen.getByRole("alert")).toHaveClass("tw-bg-danger-100");
    expect(screen.getByText("Error")).toHaveClass("tw-sr-only");
    expect(screen.getByTestId("toast-title")).toHaveTextContent("Oops");
    expect(screen.getAllByTestId("toast-message")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("ReactToastService shows, counts down and removes toasts in the container", () => {
    jest.useFakeTimers();
    const service = new ReactToastService();
    renderWithServices(<ToastContainer />, {
      i18n,
      services: new Map<unknown, unknown>([[ToastService, service]]),
    });
    act(() => service.showToast({ message: "Hello Bitwarden!", variant: "info" }));
    act(() => jest.advanceTimersByTime(0));
    const toast = document.querySelector(".ngx-toastr") as HTMLElement;
    expect(toast).toHaveStyle({ opacity: "1" });
    expect(toast.parentElement).toHaveAttribute("id", "toast-container");

    act(() => jest.advanceTimersByTime(5000));
    expect(toast).toHaveStyle({ opacity: "0" });
    act(() => jest.advanceTimersByTime(300));
    expect(document.querySelector(".ngx-toastr")).toBeNull();
    jest.useRealTimers();
  });

  it("ReactToastService keeps at most five open, dismissing the oldest", () => {
    jest.useFakeTimers();
    const service = new ReactToastService();
    renderWithServices(<ToastContainer />, {
      i18n,
      services: new Map<unknown, unknown>([[ToastService, service]]),
    });
    act(() => {
      for (let i = 0; i < 6; i++) {
        service.showToast({ message: `Toast ${i}` });
      }
    });
    act(() => jest.advanceTimersByTime(300));
    expect(screen.queryByText("Toast 0")).toBeNull();
    expect(screen.getAllByTestId("toast-message")).toHaveLength(5);
    // Newest on top
    expect(screen.getAllByTestId("toast-message")[0]).toHaveTextContent("Toast 5");
    jest.useRealTimers();
  });
});

describe("CopyClick (ported from copy-click.directive.spec.ts)", () => {
  const copyToClipboard = jest.fn();
  const showToast = jest.fn();
  const onCopy = jest.fn();

  function renderButtons() {
    return renderWithServices(
      <>
        <CopyClick value="no toast shown">
          <button type="button">noToast</button>
        </CopyClick>
        <CopyClick value="info toast shown" showToast="info">
          <button type="button">infoToast</button>
        </CopyClick>
        <CopyClick value="success toast shown" showToast>
          <button type="button">successToast</button>
        </CopyClick>
        <CopyClick value="toast with label" showToast valueLabel="Content">
          <button type="button">toastWithLabel</button>
        </CopyClick>
      </>,
      {
        i18n,
        services: new Map<unknown, unknown>([
          [PlatformUtilsService, { copyToClipboard }],
          [ToastService, { showToast }],
          [CopyClickListener, { onCopy }],
        ]),
      },
    );
  }

  beforeEach(() => {
    copyToClipboard.mockClear();
    showToast.mockClear();
    onCopy.mockClear();
  });

  it("copies the value for all variants of toasts", () => {
    renderButtons();
    fireEvent.click(screen.getByText("noToast"));
    expect(copyToClipboard).toHaveBeenCalledWith("no toast shown");
    fireEvent.click(screen.getByText("infoToast"));
    expect(copyToClipboard).toHaveBeenCalledWith("info toast shown");
    fireEvent.click(screen.getByText("successToast"));
    expect(copyToClipboard).toHaveBeenCalledWith("success toast shown");
  });

  it("does not show a toast without showToast", () => {
    renderButtons();
    fireEvent.click(screen.getByText("noToast"));
    expect(showToast).not.toHaveBeenCalled();
  });

  it("shows a success toast with showToast", () => {
    renderButtons();
    fireEvent.click(screen.getByText("successToast"));
    expect(showToast).toHaveBeenCalledWith({ message: "copySuccessful", variant: "success" });
  });

  it("shows the given variant", () => {
    renderButtons();
    fireEvent.click(screen.getByText("infoToast"));
    expect(showToast).toHaveBeenCalledWith({ message: "copySuccessful", variant: "info" });
  });

  it("includes the label in the message", () => {
    renderButtons();
    fireEvent.click(screen.getByText("toastWithLabel"));
    expect(showToast).toHaveBeenCalledWith({ message: "valueCopied Content", variant: "success" });
  });

  it("calls the copy listener", () => {
    renderButtons();
    fireEvent.click(screen.getByText("successToast"));
    expect(onCopy).toHaveBeenCalledWith("success toast shown");
  });
});

describe("Badge tooltip (ported from badge.component.spec.ts)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const tooltipText = () => {
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    return document.querySelector("[role=tooltip]")?.textContent ?? "";
  };
  const badge = () => document.querySelector("[bitbadge]") as HTMLElement;

  it("uses the badge's text", () => {
    renderWithServices(<Badge>Personal</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Personal");
  });

  it("re-reads the badge's text when it changes", () => {
    const { rerender } = renderWithServices(<Badge>Personal</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Personal");
    fireEvent.mouseLeave(badge());
    rerender(<Badge>Work</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Work");
  });

  it("is empty when the badge does not truncate", () => {
    renderWithServices(<Badge truncate={false}>Personal</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("");
  });

  it("is re-read on keyboard focus", () => {
    renderWithServices(<Badge tabIndex={0}>Work</Badge>);
    badge().matches = jest.fn((s: string) => s === ":focus-visible");
    fireEvent.focus(badge());
    expect(tooltipText()).toBe("Work");
  });

  it("is not overwritten by the badge's text when the consumer supplies content", () => {
    renderWithServices(<Badge tooltip="Custom content">Personal</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Custom content");
  });

  it("consumer content wins after the badge has set its own", () => {
    const { rerender } = renderWithServices(<Badge>Personal</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Personal");
    fireEvent.mouseLeave(badge());
    rerender(<Badge tooltip="Custom content">Work</Badge>);
    fireEvent.mouseEnter(badge());
    expect(tooltipText()).toBe("Custom content");
  });
});

describe("IconButton tooltip", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    [{ label: "Label" }, "Label"],
    [{ label: "Label", title: "Title" }, "Title"],
    [{ label: "Label", title: "Title", tooltip: "Custom" }, "Custom"],
  ])("%o shows %s", (props, expected) => {
    renderWithServices(<IconButton icon="bwi-trash" {...props} />, { i18n });
    fireEvent.mouseEnter(screen.getByRole("button"));
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(screen.getByRole("tooltip")).toHaveTextContent(expected);
    expect(screen.getByRole("button")).toHaveAttribute("aria-label", "Label");
  });
});

describe("Overflow list (characterization of overflow-list.directive.spec.ts)", () => {
  const original = Element.prototype.getBoundingClientRect;
  beforeAll(() => {
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      const width = Number(this.getAttribute("data-width") ?? 0);
      return {
        width,
        height: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
  });
  afterAll(() => {
    Element.prototype.getBoundingClientRect = original;
  });

  function Row({
    items,
    containerWidth,
    pinIndex = null,
    triggerWidth = 0,
    alwaysShow = false,
    onList,
  }: {
    items: { id: string; width: number }[];
    containerWidth: number | null;
    pinIndex?: number | null;
    triggerWidth?: number;
    alwaysShow?: boolean;
    onList?: (list: ReturnType<typeof useOverflowList>) => void;
  }) {
    const list = useOverflowList({
      itemKeys: items.map((i) => i.id),
      gap: 8,
      containerWidth,
      pinIndex,
      alwaysShowTrigger: alwaysShow,
    });
    onList?.(list);
    const { attachList } = list;
    return (
      <div ref={attachList} {...list.listProps} style={list.style}>
        {items.map((item) => (
          <button key={item.id} type="button" data-width={item.width} {...list.itemProps(0)}>
            {item.id}
          </button>
        ))}
        <button type="button" data-width={triggerWidth} {...list.triggerProps}>
          More
        </button>
      </div>
    );
  }

  const items = [
    { id: "a", width: 100 },
    { id: "b", width: 100 },
    { id: "c", width: 100 },
  ];

  it("hides what doesn't fit, reserving the trigger's width", async () => {
    let list!: ReturnType<typeof useOverflowList>;
    renderWithServices(
      <Row items={items} containerWidth={230} triggerWidth={50} onList={(l) => (list = l)} />,
    );
    await waitFor(() => expect(list.measured).toBe(true));
    expect(list.overflow).toEqual([1, 2]);
    expect(screen.getByText("b")).toHaveAttribute("hidden");
    expect(screen.getByText("b").style.display).toBe("none");
    expect(screen.getByText("More")).not.toHaveAttribute("hidden");
    expect(list.shouldShrink(0)).toBe(true);
  });

  it("hides the trigger once everything fits, unless it always shows", async () => {
    let list!: ReturnType<typeof useOverflowList>;
    const { rerender } = renderWithServices(
      <Row items={items} containerWidth={1000} onList={(l) => (list = l)} />,
    );
    await waitFor(() => expect(list.ready).toBe(true));
    expect(list.triggerHidden).toBe(true);
    expect(screen.getByText("More")).toHaveAttribute("hidden");
    rerender(<Row items={items} containerWidth={1000} alwaysShow onList={(l) => (list = l)} />);
    expect(list.triggerHidden).toBe(false);
  });

  it("keeps the pinned item when the trigger reserve consumes the container", async () => {
    let list!: ReturnType<typeof useOverflowList>;
    renderWithServices(
      <Row
        items={items}
        containerWidth={40}
        triggerWidth={50}
        pinIndex={1}
        onList={(l) => (list = l)}
      />,
    );
    await waitFor(() => expect(list.measured).toBe(true));
    expect(list.displayed).toEqual([1]);
    expect(list.overflow).toEqual([0, 2]);
  });

  it("falls back to all-displayed while a grown item set is measured", async () => {
    let list!: ReturnType<typeof useOverflowList>;
    const { rerender } = renderWithServices(
      <Row items={items} containerWidth={230} onList={(l) => (list = l)} />,
    );
    await waitFor(() => expect(list.measured).toBe(true));
    rerender(
      <Row
        items={[...items, { id: "d", width: 100 }]}
        containerWidth={230}
        onList={(l) => (list = l)}
      />,
    );
    expect(list.overflow).toEqual([]);
    await waitFor(() => expect(list.measured).toBe(true));
    expect(list.overflow.length).toBeGreaterThan(0);
    expect(Math.max(...list.overflow)).toBeLessThan(4);
  });

  it("pack is the Angular pure function (spot check)", () => {
    expect(pack([100, 100, 100], 230, 8, null)).toEqual({ displayed: [0, 1], overflow: [2] });
  });
});

describe("ChipGroup (characterization of chip-group.component.spec.ts)", () => {
  const CHIP_WIDTH = 80;
  const TRIGGER_WIDTH = 40;
  let containerWidth = 1000;
  const originalRect = Element.prototype.getBoundingClientRect;
  const originalClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;

  beforeAll(() => {
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      const width = this.hasAttribute("bitoverflowtrigger")
        ? TRIGGER_WIDTH
        : this.hasAttribute("bit-chip-action") || this.tagName === "BIT-CHIP"
          ? CHIP_WIDTH
          : 0;
      return {
        width,
        height: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
    Object.defineProperty(Element.prototype, "clientWidth", {
      configurable: true,
      get(this: Element) {
        return this.hasAttribute("bitoverflowlist") ? containerWidth : 0;
      },
    });
  });
  afterAll(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    Object.defineProperty(Element.prototype, "clientWidth", originalClientWidth);
  });
  beforeEach(() => {
    containerWidth = 1000;
  });

  const chips: ChipGroupItem[] = [
    { id: "1", label: "One" },
    { id: "2", label: "Two" },
    { id: "3", label: "Three" },
    { id: "4", label: "Four" },
  ];

  const rowChips = () =>
    Array.from(document.querySelectorAll<HTMLElement>("bit-chip-group [bit-chip-action]")).filter(
      (el) => !el.hasAttribute("bitoverflowtrigger"),
    );

  it("renders a chip per item and names the group", async () => {
    renderWithServices(<ChipGroup chips={chips} accessibleName="Folders" />, { i18n });
    expect(rowChips().map((c) => c.textContent)).toEqual(["One", "Two", "Three", "Four"]);
    expect(screen.getByRole("group")).toHaveAccessibleName("Folders");
  });

  it("emits the whole activated item", () => {
    const onChipSelect = jest.fn();
    renderWithServices(<ChipGroup chips={chips} onChipSelect={onChipSelect} />, { i18n });
    fireEvent.click(rowChips()[1]);
    expect(onChipSelect).toHaveBeenCalledWith(chips[1]);
  });

  it("packs overflow into a popover; activating one there closes it", async () => {
    containerWidth = 260;
    const onChipSelect = jest.fn();
    renderWithServices(<ChipGroup chips={chips} onChipSelect={onChipSelect} />, { i18n });
    const trigger = () => document.querySelector("[bitoverflowtrigger]") as HTMLElement;
    await waitFor(() => expect(trigger()).toHaveTextContent("+2"));
    fireEvent.click(trigger());
    const popoverChips = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>(".cdk-overlay-container [bit-chip-action]"),
      );
    await waitFor(() =>
      expect(popoverChips().map((c) => c.textContent)).toEqual(["Three", "Four"]),
    );
    fireEvent.click(popoverChips()[0]);
    expect(onChipSelect).toHaveBeenCalledWith(chips[2]);
    expect(document.querySelector(".cdk-overlay-container [role=dialog]")).toBeNull();
  });

  it("dismissible: emits dismiss, not select", () => {
    const onChipSelect = jest.fn();
    const onChipDismiss = jest.fn();
    renderWithServices(
      <ChipGroup
        chips={chips}
        dismissible
        onChipSelect={onChipSelect}
        onChipDismiss={onChipDismiss}
      />,
      { i18n },
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove One" }));
    expect(onChipDismiss).toHaveBeenCalledWith(chips[0]);
    fireEvent.click(document.querySelector("bit-chip")!);
    expect(onChipSelect).not.toHaveBeenCalled();
  });
});

describe("BadgeGroup", () => {
  it("renders badges with screen-reader separators and a +N trigger", () => {
    renderWithServices(<BadgeGroup badges={[{ label: "A" }, { label: "B" }]} />, { i18n });
    expect(document.querySelectorAll("bit-badge-group [bitbadge]")).toHaveLength(2);
    expect(document.querySelectorAll("bit-badge-group .tw-sr-only")).toHaveLength(2);
    expect(document.querySelector("[bitoverflowtrigger]")).toHaveAttribute(
      "aria-label",
      "Show more",
    );
  });
});

describe("ChipFilter (characterization of chip-filter.component.spec.ts)", () => {
  const options: ChipFilterOption<string>[] = [
    { label: "Option 1", value: "opt1", icon: "bwi-folder" },
    { label: "Option 2", value: "opt2" },
    {
      label: "Parent Option",
      value: "parent",
      children: [
        { label: "Child 1", value: "child1" },
        { label: "Child 2", value: "child2" },
      ],
    },
  ];
  const chipButton = () => document.querySelector("button[bit-chip-content]") as HTMLButtonElement;
  const panel = () => document.querySelector(".bit-menu-panel");
  const item = (name: string) => screen.getByRole("menuitem", { name });

  it("shows the placeholder text and icon", () => {
    renderWithServices(
      <ChipFilter placeholderText="Folder" placeholderIcon="bwi-folder" options={options} />,
      { i18n },
    );
    expect(chipButton()).toHaveTextContent("Folder");
    expect(chipButton()).toHaveAttribute("title", "Folder");
    expect(chipButton().querySelector(".bwi-folder")).not.toBeNull();
    expect(chipButton().querySelector(".bwi-angle-down")).not.toBeNull();
  });

  it("disabled: disables the button and doesn't open", () => {
    renderWithServices(<ChipFilter placeholderText="Folder" options={options} disabled />, {
      i18n,
    });
    expect(chipButton()).toBeDisabled();
    chipButton().click();
    expect(panel()).toBeNull();
  });

  it("opens, focuses the first item, selects, and notifies", () => {
    const onChange = jest.fn();
    renderWithServices(
      <ChipFilter placeholderText="Folder" options={options} onChange={onChange} />,
      { i18n },
    );
    fireEvent.click(chipButton());
    expect(panel()).not.toBeNull();
    expect(document.activeElement).toBe(item("Option 1"));
    fireEvent.click(item("Option 2"));
    expect(onChange).toHaveBeenCalledWith("opt2");
    expect(panel()).toBeNull();
    expect(chipButton()).toHaveTextContent("Option 2");
    expect(document.querySelector("bit-chip-filter")).toHaveClass("tw-bg-bg-brand-softer");
  });

  it("navigates into and out of a submenu without closing", () => {
    renderWithServices(<ChipFilter placeholderText="Folder" options={options} />, { i18n });
    fireEvent.click(chipButton());
    fireEvent.click(item("Parent Option"));
    expect(panel()).not.toBeNull();
    expect(item("Back to Folder")).toBeTruthy();
    expect(item("View items in Parent Option")).toBeTruthy();
    expect(item("Child 1")).toBeTruthy();
    fireEvent.click(item("Back to Folder"));
    expect(item("Option 1")).toBeTruthy();
  });

  it("clears with the dismiss button", () => {
    const onChange = jest.fn();
    renderWithServices(
      <ChipFilter placeholderText="Folder" options={options} value="opt1" onChange={onChange} />,
      { i18n },
    );
    expect(chipButton()).toHaveTextContent("Option 1");
    fireEvent.click(screen.getByRole("button", { name: "Remove Option 1" }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(chipButton()).toHaveTextContent("Folder");
  });

  it("selects a nested option from a value and opens on its parent's submenu", () => {
    renderWithServices(<ChipFilter placeholderText="Folder" options={options} value="child1" />, {
      i18n,
    });
    expect(chipButton()).toHaveTextContent("Child 1");
    fireEvent.click(chipButton());
    expect(item("Back to Folder")).toBeTruthy();
    expect(item("Child 2")).toBeTruthy();
  });

  it("finds the selection again when options change", () => {
    const { rerender } = renderWithServices(
      <ChipFilter placeholderText="Folder" options={options} value="opt2" />,
      { i18n },
    );
    rerender(
      <ChipFilter
        placeholderText="Folder"
        options={[...options, { label: "Option 3", value: "opt3" }]}
        value="opt2"
      />,
    );
    expect(chipButton()).toHaveTextContent("Option 2");
  });
});
