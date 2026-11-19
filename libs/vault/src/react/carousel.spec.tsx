import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";

import { ServicesProvider } from "@bitwarden/react-core";

import { VaultCarousel, VaultCarouselHandle } from "./carousel";

const slides = ["First", "Second", "Third"].map((label) => ({
  label,
  content: <p>{label} content</p>,
}));

function setup(props: Partial<Parameters<typeof VaultCarousel>[0]> = {}) {
  jest
    .spyOn(window, "getComputedStyle")
    .mockImplementation(
      () => ({ display: "block", visibility: "visible", getPropertyValue: () => "" }) as never,
    );
  const onSlideChange = jest.fn();
  const ref = createRef<VaultCarouselHandle>();
  const locator = {
    get: () => ({ t: (key: string) => key }),
    getOptional: (): null => null,
  };
  render(
    <ServicesProvider locator={locator as never}>
      <VaultCarousel
        ref={ref}
        label="Tour"
        slides={slides}
        onSlideChange={onSlideChange}
        {...props}
      />
    </ServicesProvider>,
  );
  return { onSlideChange, ref };
}

const tabs = () => screen.getAllByRole("tab");

describe("VaultCarousel", () => {
  afterEach(() => jest.restoreAllMocks());

  it("labels the carousel and shows the first slide", () => {
    setup();
    const section = screen.getByLabelText("Tour");
    expect(section.getAttribute("aria-roledescription")).toBe("carousel");
    expect(screen.getAllByText("First content").length).toBeGreaterThan(0);
    expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it("selects a slide from its button and emits the index", () => {
    const { onSlideChange } = setup();
    fireEvent.click(tabs()[2]);
    expect(onSlideChange).toHaveBeenCalledWith(2);
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
  });

  it("arrows are disabled at the ends and move between slides", () => {
    const { onSlideChange } = setup();
    expect((screen.getByLabelText("back") as HTMLButtonElement).getAttribute("aria-disabled")).toBe(
      "true",
    );
    fireEvent.click(screen.getByLabelText("next"));
    expect(onSlideChange).toHaveBeenLastCalledWith(1);
  });

  it("hideArrows removes the arrow buttons", () => {
    setup({ hideArrows: true });
    expect(screen.queryByLabelText("back")).toBeNull();
    expect(screen.queryByLabelText("next")).toBeNull();
  });

  it("nextSlide/prevSlide stop at the ends", () => {
    const { ref, onSlideChange } = setup();
    act(() => ref.current!.prevSlide());
    expect(onSlideChange).not.toHaveBeenCalled();
    act(() => ref.current!.nextSlide());
    act(() => ref.current!.nextSlide());
    act(() => ref.current!.nextSlide());
    expect(onSlideChange.mock.calls).toEqual([[1], [2]]);
  });

  it("arrow keys move focus with wrap, Home and End, without selecting", () => {
    const { onSlideChange } = setup();
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(tabs()[2]);
    fireEvent.keyDown(list, { key: "Home" });
    expect(document.activeElement).toBe(tabs()[0]);
    fireEvent.keyDown(list, { key: "End" });
    expect(document.activeElement).toBe(tabs()[2]);
    expect(onSlideChange).not.toHaveBeenCalled();
  });
});
