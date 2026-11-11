import { render } from "@testing-library/react";

import { IconTile, iconTileColors } from "./icon-tile";

// Ported from libs/components/src/icon-tile/icon-tile.component.spec.ts. The "creates" case is
// dropped. Color assertions jsdom's CSS parser can't verify go through `iconTileColors`, as the
// Angular spec read the protected `colorStyles` signal.
describe("IconTile", () => {
  const tile = (container: HTMLElement) =>
    container.querySelector("bit-icon-tile")!.children[0] as HTMLElement;

  it("has aria-hidden on icon element", () => {
    const { container } = render(<IconTile icon="bwi-star" />);
    expect(container.querySelector("bit-icon")).toHaveAttribute("aria-hidden", "true");
  });

  describe("variant colors", () => {
    it("applies the default variant's decorative CSS variables", () => {
      expect(iconTileColors("primary", "subtle")).toEqual({
        background: "var(--color-bg-decorative-brand)",
        border: "var(--color-border-decorative-brand)",
        text: "var(--color-fg-decorative-brand)",
      });
    });

    it("responds to emphasis for decorative families", () => {
      expect(iconTileColors("teal", "bold")).toEqual({
        background: "var(--color-bg-decorative-teal-bold)",
        border: "var(--color-border-decorative-teal-bold)",
        text: "var(--color-fg-decorative-teal-bold)",
      });
    });

    it("ignores emphasis for semantic alias variants", () => {
      expect(iconTileColors("primary", "bold")).toEqual({
        background: "var(--color-bg-decorative-brand)",
        border: "var(--color-border-decorative-brand)",
        text: "var(--color-fg-decorative-brand)",
      });
    });
  });

  describe("custom color", () => {
    it("applies the custom color as fill, overriding the variant tokens", () => {
      const { container } = render(<IconTile icon="bwi-star" color="#175ddc" />);
      expect(tile(container).style.backgroundColor).toBe("rgb(23, 93, 220)");
      expect(tile(container).className).toContain("tw-border");
    });

    it("uses white foreground and a lightened border for a dark custom color", () => {
      const { container } = render(<IconTile icon="bwi-star" color="#175ddc" />);
      expect(tile(container).style.color).toBe("white");
      expect(iconTileColors("primary", "subtle", "#175ddc").border).toBe(
        "hsl(from #175ddc h s calc(l + 15))",
      );
    });

    it("uses dark foreground and a darkened border for a light custom color", () => {
      const { container } = render(<IconTile icon="bwi-star" color="#f8e71c" />);
      expect(tile(container).style.color).toBe("black");
      expect(iconTileColors("primary", "subtle", "#f8e71c").border).toBe(
        "hsl(from #f8e71c h s calc(l - 15))",
      );
    });
  });

  describe("accessibility", () => {
    it("sets aria-label and role when ariaLabel is provided", () => {
      const { container } = render(<IconTile icon="bwi-star" ariaLabel="Success indicator" />);
      expect(tile(container)).toHaveAttribute("aria-label", "Success indicator");
      expect(tile(container)).toHaveAttribute("role", "img");
    });

    it("does not set role when ariaLabel is not provided", () => {
      const { container } = render(<IconTile icon="bwi-star" />);
      expect(tile(container)).not.toHaveAttribute("aria-label");
      expect(tile(container)).not.toHaveAttribute("role");
    });

    it("updates aria-label when input changes", () => {
      const { container, rerender } = render(
        <IconTile icon="bwi-star" ariaLabel="Initial label" />,
      );
      expect(tile(container)).toHaveAttribute("aria-label", "Initial label");

      rerender(<IconTile icon="bwi-star" ariaLabel="Updated label" />);
      expect(tile(container)).toHaveAttribute("aria-label", "Updated label");
    });
  });

  it("sizes the container and icon", () => {
    const { container } = render(<IconTile icon="bwi-star" size="xl" />);
    expect(tile(container)).toHaveClass("tw-size-16", "tw-rounded-xl");
    expect(container.querySelector("bit-icon")).toHaveClass("bwi", "bwi-star", "tw-text-4xl");
  });
});
