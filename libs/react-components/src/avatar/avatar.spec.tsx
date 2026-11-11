import { fireEvent, render } from "@testing-library/react";

import { Avatar, avatarColors, avatarDisplayChars } from "./avatar";
import { getAvatarDefaultColor } from "./avatar-color";

describe("Avatar", () => {
  describe("display characters", () => {
    it.each([
      ["Jane Doe", "JD"],
      ["jane", "JA"],
      ["a b c", "AB"],
      ["", ""],
      [undefined, ""],
      ["😀 Smile", "😀"],
    ])("%p shows %p", (text, chars) => {
      expect(avatarDisplayChars(text)).toBe(chars);
    });
  });

  describe("colors", () => {
    it("uses a palette color by name", () => {
      expect(avatarColors("teal")).toEqual({ bg: "#007c95", bgHover: "#006278", text: "white" });
    });

    it("picks a default color from the id before the text", () => {
      expect(getAvatarDefaultColor("some-id", "Jane")).toBe(getAvatarDefaultColor("some-id"));
      expect(avatarColors(undefined, "some-id", "x").bg).toBe(
        avatarColors(getAvatarDefaultColor("some-id")).bg,
      );
    });

    it("darkens a custom color on hover and picks a contrasting text color", () => {
      expect(avatarColors("#f8e71c")).toEqual({
        bg: "#f8e71c",
        bgHover: "hsl(from #f8e71c h calc(s - 10) calc(l - 10))",
        text: "black",
      });
    });
  });

  it("renders a sized bit-avatar with the color variables and a title", () => {
    const { container } = render(<Avatar text="Jane Doe" color="brand" size="lg" />);
    const host = container.querySelector("bit-avatar") as HTMLElement;

    expect(host).toHaveClass("tw-size-11", "tw-group/avatar");
    expect(host.style.getPropertyValue("--avatar-bg")).toBe("#175ddc");
    expect(container.querySelector("title")).toHaveTextContent("Jane Doe");
    expect(container.querySelector("text")).toHaveTextContent("JD");
    expect(container.querySelector("text")).toHaveClass("tw-fill-fg-white");
  });

  it("prefers the title over the text for the svg title", () => {
    const { container } = render(<Avatar text="Jane" title="Account" />);
    expect(container.querySelector("title")).toHaveTextContent("Account");
  });

  it("aria-disables a button avatar and swallows its clicks", () => {
    const onClick = jest.fn();
    const { container } = render(<Avatar as="button" text="J" disabled onClick={onClick} />);
    const button = container.querySelector("button")!;

    expect(button).toHaveAttribute("bit-avatar", "");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toHaveAttribute("disabled");

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("lets clicks through when enabled", () => {
    const onClick = jest.fn();
    const { container } = render(<Avatar as="button" text="J" onClick={onClick} />);
    fireEvent.click(container.querySelector("button")!);
    expect(onClick).toHaveBeenCalled();
  });
});
