import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { IconButton } from "../icon-button/icon-button";
import { renderWithServices } from "../test-utils/render-with-services";
import { Tooltip, TOOLTIP_DELAY_MS } from "../tooltip/tooltip";

import {
  defaultMenuPositions,
  Menu,
  MenuItem,
  MenuTrigger,
  MenuTriggerHandle,
  menuPositions,
} from "./menu";

const panel = () => document.querySelector(".bit-menu-panel");

function TestApp({ onClosed }: { onClosed?: () => void }) {
  return (
    <MenuTrigger
      menu={
        <Menu onClosed={onClosed}>
          <MenuItem as="a" id="item1">
            Item 1
          </MenuItem>
          <MenuItem as="a" id="item2" disabled>
            Item 2
          </MenuItem>
          <MenuItem as="a" id="item3">
            Item 3
          </MenuItem>
        </Menu>
      }
    >
      <button type="button">Open menu</button>
    </MenuTrigger>
  );
}

afterEach(() => {
  document.querySelectorAll(".cdk-overlay-container").forEach((el) => el.remove());
});

describe("Menu (ported from menu.component.spec.ts)", () => {
  it("opens when the trigger is clicked", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    expect(panel()).toBeTruthy();
  });

  it("closes when the trigger is clicked", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    fireEvent.click(screen.getByText("Open menu"));
    expect(panel()).toBeFalsy();
  });

  it("closes when a menu item is clicked", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    fireEvent.click(document.querySelector("#item1")!);
    expect(panel()).toBeFalsy();
  });

  it("closes when the backdrop is clicked", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    fireEvent.click(document.querySelector(".cdk-overlay-backdrop")!);
    expect(panel()).toBeFalsy();
  });

  it("does not open when the trigger button is disabled", () => {
    render(<TestApp />);
    const trigger = screen.getByText("Open menu");
    trigger.setAttribute("disabled", "true");
    trigger.click();
    expect(panel()).toBeFalsy();
  });

  it("opens on right-click", () => {
    let handle: MenuTriggerHandle | null = null;
    render(
      <MenuTrigger
        ref={(h) => {
          handle = h;
        }}
        menu={
          <Menu>
            <MenuItem>Item</MenuItem>
          </Menu>
        }
      >
        <button type="button">Open</button>
      </MenuTrigger>,
    );
    act(() =>
      handle!.toggleMenuOnRightClick(new MouseEvent("contextmenu", { clientX: 10, clientY: 10 })),
    );
    expect(panel()).toBeTruthy();
    // A context menu has no backdrop.
    expect(document.querySelector(".cdk-overlay-backdrop")).toBeNull();
  });

  it("uses the default positions unchanged without a preference", () => {
    expect(menuPositions()).toBe(defaultMenuPositions);
  });

  it("moves the preferred position to the front and keeps the rest as fallbacks", () => {
    const positions = menuPositions("above-end");
    expect(positions[0].id).toBe("above-end");
    expect(positions.slice(1).map((p) => p.id)).toEqual([
      "below-start",
      "below-end",
      "above-start",
    ]);
  });

  it("clears open state when closed from outside the trigger", () => {
    function OnPushLike() {
      const [open, setOpen] = useState(false);
      return (
        <MenuTrigger
          onOpenChange={setOpen}
          menu={
            <Menu>
              <MenuItem as="a">Item 1</MenuItem>
            </Menu>
          }
        >
          <button type="button" className={open ? "is-open" : ""}>
            Open menu
          </button>
        </MenuTrigger>
      );
    }
    render(<OnPushLike />);
    const trigger = screen.getByText("Open menu");
    fireEvent.click(trigger);
    expect(trigger).toHaveClass("is-open");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(document.querySelector(".cdk-overlay-backdrop")!);
    expect(trigger).not.toHaveClass("is-open");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("suppresses the trigger's tooltip while open", () => {
    jest.useFakeTimers();
    renderWithServices(
      <MenuTrigger
        menu={
          <Menu>
            <MenuItem>Item</MenuItem>
          </Menu>
        }
      >
        <IconButton icon="bwi-ellipsis-v" label="Options" />
      </MenuTrigger>,
      { i18n: { loading: "Loading" } },
    );
    const trigger = screen.getByRole("button", { name: "Options" });
    fireEvent.click(trigger);
    fireEvent.mouseEnter(trigger);
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip")).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseEnter(trigger);
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip-container")).toHaveAttribute(
      "data-visible",
      "true",
    );
    jest.useRealTimers();
  });
});

describe("Menu characterization", () => {
  it("focuses the first item on open and moves with arrows, skipping disabled, wrapping", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    expect(document.activeElement).toBe(document.querySelector("#item1"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(document.querySelector("#item3"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(document.querySelector("#item1"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(document.querySelector("#item3"));
  });

  it("Escape closes and returns focus to the trigger", () => {
    render(<TestApp />);
    const trigger = screen.getByText("Open menu");
    fireEvent.click(trigger);
    const event = fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(event).toBe(false); // default prevented
    expect(panel()).toBeFalsy();
    expect(document.activeElement).toBe(trigger);
  });

  it("Tab closes a menu-role menu", () => {
    render(<TestApp />);
    fireEvent.click(screen.getByText("Open menu"));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(panel()).toBeFalsy();
  });

  it("emits closed twice for an item click, as Angular does", () => {
    const onClosed = jest.fn();
    render(<TestApp onClosed={onClosed} />);
    fireEvent.click(screen.getByText("Open menu"));
    fireEvent.click(document.querySelector("#item1")!);
    expect(onClosed).toHaveBeenCalledTimes(2);
  });

  it("renders the CDK overlay structure with roles and the bit-menu host", () => {
    const { container } = render(<TestApp />);
    expect(container.querySelector("bit-menu")).not.toBeNull();
    fireEvent.click(screen.getByText("Open menu"));
    const pane = panel()!;
    expect(pane).toHaveClass("cdk-overlay-pane");
    expect(pane.parentElement).toHaveClass("cdk-overlay-connected-position-bounding-box");
    expect(pane.querySelector("[role=menu]")).toHaveAttribute("tabindex", "-1");
    expect(document.querySelector("#item1")).toHaveAttribute("role", "menuitem");
    expect(document.querySelector("#item2")).toHaveAttribute("disabled");
    expect(document.querySelectorAll(".cdk-focus-trap-anchor")).toHaveLength(2);
  });
});

describe("Tooltip", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("shows after the delay on hover and hides on leave", () => {
    render(
      <Tooltip content="Hello Tooltip">
        <button type="button">Hover or focus me</button>
      </Tooltip>,
    );
    const button = screen.getByText("Hover or focus me");
    fireEvent.mouseEnter(button);
    const container = () => document.querySelector(".bit-tooltip-container");
    expect(container()).toHaveAttribute("data-visible", "false");
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(container()).toHaveAttribute("data-visible", "true");
    expect(container()).toHaveAttribute("data-position", "above-center");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Hello Tooltip");
    fireEvent.mouseLeave(button);
    expect(container()).toBeNull();
  });

  it("shows on focus-visible but not on mouse focus", () => {
    render(
      <Tooltip content="Hello Tooltip">
        <button type="button">Hover or focus me</button>
      </Tooltip>,
    );
    const button = screen.getByText("Hover or focus me");
    fireEvent.focus(button);
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip-container")).toBeNull();

    fireEvent.blur(button);
    button.matches = jest.fn((selector: string) => selector === ":focus-visible");
    fireEvent.focus(button);
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip-container")).toHaveAttribute(
      "data-visible",
      "true",
    );
  });

  it("tears down a visible tooltip when suppressed, and is a no-op while suppressed", () => {
    function Host({ suppressed }: { suppressed: boolean }) {
      return (
        <Tooltip content="Hi" suppressed={suppressed}>
          <button type="button">Trigger</button>
        </Tooltip>
      );
    }
    const { rerender } = render(<Host suppressed={false} />);
    fireEvent.mouseEnter(screen.getByText("Trigger"));
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip-container")).not.toBeNull();
    rerender(<Host suppressed={true} />);
    expect(document.querySelector(".bit-tooltip-container")).toBeNull();
    fireEvent.mouseEnter(screen.getByText("Trigger"));
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(document.querySelector(".bit-tooltip-container")).toBeNull();
  });

  it("adds its id to aria-describedby on request", () => {
    render(
      <Tooltip content="Hi" addTooltipToDescribedby>
        <button type="button" aria-describedby="other">
          Trigger
        </button>
      </Tooltip>,
    );
    expect(screen.getByText("Trigger").getAttribute("aria-describedby")).toMatch(
      /^other bit-tooltip-\d+$/,
    );
  });
});
