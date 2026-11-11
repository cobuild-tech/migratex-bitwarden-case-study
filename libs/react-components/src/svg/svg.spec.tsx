import { render } from "@testing-library/react";

import { BitSvg, svg } from "@bitwarden/assets/svg";

import { Svg } from "./svg";

// Ported from libs/components/src/svg/svg.components.spec.ts.
describe("Svg", () => {
  const host = (container: HTMLElement) => container.querySelector("bit-svg")!;

  it("should have empty innerHtml when input is not an Icon", () => {
    const fakeIcon = { svg: "harmful user input" } as BitSvg;

    const { container } = render(<Svg content={fakeIcon} />);

    expect(host(container).innerHTML).toBe("");
  });

  it("should contain icon when input is a safe Icon", () => {
    const icon = svg`<svg><text x="0" y="15">safe icon</text></svg>`;

    const { container } = render(<Svg content={icon} />);

    expect(host(container).innerHTML).toBe(`<svg><text x="0" y="15">safe icon</text></svg>`);
  });

  it("is hidden from assistive tech without a label, and an img with one", () => {
    const { container, rerender } = render(<Svg />);
    expect(host(container)).toHaveAttribute("aria-hidden", "true");
    expect(host(container)).toHaveAttribute("role", "presentation");

    rerender(<Svg ariaLabel="Logo" />);
    expect(host(container)).toHaveAttribute("aria-hidden", "false");
    expect(host(container)).toHaveAttribute("role", "img");
    expect(host(container)).toHaveAttribute("aria-label", "Logo");
  });
});
