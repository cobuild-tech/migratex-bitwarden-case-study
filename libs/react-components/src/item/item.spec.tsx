import { fireEvent, render, screen } from "@testing-library/react";

import { Item, ItemContent, ItemGroup } from "./item";

// Characterization of the Angular item: end-slot padding ownership, size and focus ring.
describe("Item", () => {
  const endSlots = (c: HTMLElement) =>
    Array.from(c.querySelectorAll<HTMLElement>("[data-bit-item-end-slot]"));

  it("hides empty end slots and gives main content the trailing padding", () => {
    const { container } = render(
      <Item>
        <ItemContent as="button" type="button">
          Main
        </ItemContent>
      </Item>,
    );
    const [contentEnd, itemEnd] = endSlots(container);

    expect(itemEnd.hidden).toBe(true);
    expect(contentEnd.hidden).toBe(true);
    expect(screen.getByText("Main").closest(".tw-flex-col")).toHaveClass("tw-pe-3");
    expect(contentEnd).toHaveClass("tw-pe-3");
  });

  it("lets the item end slot own the trailing padding when it has children", () => {
    const { container } = render(
      <Item size="lg" end={<button type="button">Act</button>}>
        <ItemContent as="button" type="button">
          Main
        </ItemContent>
      </Item>,
    );
    const [contentEnd, itemEnd] = endSlots(container);

    expect(itemEnd.hidden).toBe(false);
    expect(itemEnd).toHaveClass("tw-pe-4");
    expect(contentEnd).not.toHaveClass("tw-pe-4");
    expect(screen.getByText("Main").closest(".tw-flex-col")).not.toHaveClass("tw-pe-4");
    // Leading and vertical padding follow the item's size.
    expect(container.querySelector("button[bit-item-content]")).toHaveClass("tw-ps-4", "tw-py-3");
  });

  it("lets the content end slot own the padding when only it has children", () => {
    const { container } = render(
      <Item>
        <ItemContent end={<span>meta</span>}>Main</ItemContent>
      </Item>,
    );
    const [contentEnd] = endSlots(container);

    expect(contentEnd.hidden).toBe(false);
    expect(contentEnd).toHaveClass("tw-pe-3");
    expect(screen.getByText("Main").closest(".tw-flex-col")).not.toHaveClass("tw-pe-3");
  });

  it("renders secondary text and switches truncation", () => {
    const { rerender } = render(<ItemContent secondary="helper">Main</ItemContent>);
    expect(screen.getByText("helper")).toHaveAttribute("bittypography", "helper");
    expect(screen.getByText("Main")).toHaveClass("tw-truncate");

    rerender(
      <ItemContent truncate={false} secondary="helper">
        Main
      </ItemContent>,
    );
    expect(screen.getByText("Main")).toHaveClass("tw-break-words");
  });

  it("shows the focus ring only for focus-visible targets", () => {
    const { container } = render(
      <Item>
        <ItemContent as="button" type="button">
          Main
        </ItemContent>
      </Item>,
    );
    const item = container.querySelector("bit-item")!;
    const button = container.querySelector("button")!;
    const matches = jest.spyOn(button, "matches").mockReturnValue(true);

    fireEvent.focus(button);
    expect(item).toHaveClass("tw-ring-1");
    fireEvent.blur(button);
    expect(item).not.toHaveClass("tw-ring-1");

    matches.mockReturnValue(false);
    fireEvent.focus(button);
    expect(item).not.toHaveClass("tw-ring-1");
  });

  it("wraps items in a group", () => {
    const { container } = render(<ItemGroup>x</ItemGroup>);
    expect(container.querySelector("bit-item-group")).toHaveClass("tw-block");
  });
});
