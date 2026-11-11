import { act, render, renderHook, screen } from "@testing-library/react";

import { Kbd, useModifierGlyph, useModifierKey } from "./kbd";

// Ported from libs/components/src/utils/modifier-key.spec.ts.

/** jsdom reports a Linux-ish `navigator`; `platform` is readonly, hence `defineProperty`. */
const setPlatform = (platform: string, userAgent: string) => {
  Object.defineProperty(window.navigator, "platform", { value: platform, configurable: true });
  Object.defineProperty(window.navigator, "userAgent", { value: userAgent, configurable: true });
};

const asMac = () => setPlatform("MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
const asWindows = () => setPlatform("Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");

const keydown = (init: KeyboardEventInit) =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", init));
  });

const { platform, userAgent } = window.navigator;
afterEach(() => setPlatform(platform, userAgent));

describe("useModifierKey", () => {
  const create = () => renderHook(() => useModifierKey()).result;

  it("seeds Command from a Mac navigator", () => {
    asMac();
    expect(create().current).toBe("Command");
  });

  it("seeds Command from a Mac user agent alone", () => {
    setPlatform("", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    expect(create().current).toBe("Command");
  });

  it("seeds Ctrl everywhere else", () => {
    asWindows();
    expect(create().current).toBe("Ctrl");
  });

  it("corrects a wrong Ctrl seed on a Cmd chord", () => {
    asWindows();
    const key = create();
    keydown({ key: "f", metaKey: true });
    expect(key.current).toBe("Command");
  });

  it.each(["a", "e", "k", "d"])("keeps Command when a Mac user presses Ctrl+%s", (letter) => {
    asMac();
    const key = create();
    keydown({ key: letter, ctrlKey: true });
    expect(key.current).toBe("Command");
  });

  it("keeps Ctrl on a Ctrl chord", () => {
    asWindows();
    const key = create();
    keydown({ key: "f", ctrlKey: true });
    expect(key.current).toBe("Ctrl");
  });

  it("ignores a bare Meta press", () => {
    asWindows();
    const key = create();
    keydown({ key: "Meta", metaKey: true });
    expect(key.current).toBe("Ctrl");
  });

  it("ignores a bare Control press", () => {
    asMac();
    const key = create();
    keydown({ key: "Control", ctrlKey: true });
    expect(key.current).toBe("Command");
  });

  it("ignores Cmd+Ctrl chords, which are ambiguous", () => {
    asWindows();
    const key = create();
    keydown({ key: "f", metaKey: true, ctrlKey: true });
    expect(key.current).toBe("Ctrl");
  });
});

describe("useModifierGlyph", () => {
  const create = () => renderHook(() => useModifierGlyph()).result;

  it("renders the Command glyph on a Mac", () => {
    asMac();
    expect(create().current).toBe("⌘");
  });

  it("renders Ctrl elsewhere", () => {
    asWindows();
    expect(create().current).toBe("Ctrl");
  });

  it("follows the key", () => {
    asWindows();
    const glyph = create();
    keydown({ key: "f", metaKey: true });
    expect(glyph.current).toBe("⌘");
  });
});

describe("Kbd", () => {
  it("joins keys with + and resolves the modifier", () => {
    asMac();
    const { container } = render(<Kbd keys={["modifier", "K"]} />);

    expect(Array.from(container.querySelectorAll("kbd")).map((k) => k.textContent)).toEqual([
      "⌘",
      "K",
    ]);
    expect(screen.getByText("+")).toBeInTheDocument();
    expect(container.querySelector("bit-kbd")).toHaveClass("tw-inline-flex");
  });
});
