import { render, screen } from "@testing-library/react";

import { renderWithServices } from "../test-utils/render-with-services";
import { BadgeList } from "../badge-list/badge-list";

import { Badge } from "./badge";

// Characterization of the Angular badge's markup. The Angular spec only covers the tooltip, which
// is ported with the tooltip in u08.
describe("Badge", () => {
  it("renders a span[bitBadge] with the variant and size classes", () => {
    const { container } = render(<Badge>Personal</Badge>);
    const badge = container.firstElementChild!;

    expect(badge.tagName).toBe("SPAN");
    expect(badge).toHaveAttribute("bitbadge", "");
    expect(badge).toHaveClass("tw-rounded-full", "tw-text-sm/5", "tw-bg-bg-brand-softer");
    expect(screen.getByText("Personal")).toHaveClass("tw-truncate");
  });

  it("renders bit-badge when asked", () => {
    const { container } = render(<Badge as="bit-badge">x</Badge>);
    expect(container.firstElementChild!.tagName).toBe("BIT-BADGE");
    expect(container.firstElementChild).not.toHaveAttribute("bitbadge");
  });

  it("shows the variant's default icon, a custom one, or none", () => {
    const { container, rerender } = render(<Badge variant="success">x</Badge>);
    expect(container.querySelector("bit-icon")).toHaveClass("bwi-check-circle", "tw-text-base/5");

    rerender(
      <Badge variant="success" startIcon="bwi-star" size="small">
        x
      </Badge>,
    );
    expect(container.querySelector("bit-icon")).toHaveClass("bwi-star", "tw-text-sm/3");

    rerender(
      <Badge variant="success" startIcon={null}>
        x
      </Badge>,
    );
    expect(container.querySelector("bit-icon")).toBeNull();

    rerender(<Badge variant="primary">x</Badge>);
    expect(container.querySelector("bit-icon")).toBeNull();
  });

  it("does not truncate when truncate is false", () => {
    render(<Badge truncate={false}>Personal</Badge>);
    expect(screen.getByText("Personal")).not.toHaveClass("tw-truncate");
  });
});

describe("BadgeList", () => {
  it("shows every item with screen-reader separators", () => {
    const { container } = renderWithServices(<BadgeList items={["a", "b"]} />);
    expect(container.querySelectorAll("[bitbadge]")).toHaveLength(2);
    expect(container.querySelectorAll(".tw-sr-only")).toHaveLength(1);
  });

  it("collapses overflow into a +N more badge", () => {
    const { container } = renderWithServices(
      <BadgeList items={["a", "b", "c", "d"]} maxItems={3} />,
      { i18n: { plusNMore: "+ __$1__ more" } },
    );
    const badges = Array.from(container.querySelectorAll("[bitbadge]")).map((b) =>
      b.textContent?.trim(),
    );
    expect(badges).toEqual(["a", "b", "+ 2 more"]);
    expect(container.querySelectorAll(".tw-sr-only")).toHaveLength(2);
  });

  it("treats maxItems below 1 as 1", () => {
    const { container } = renderWithServices(<BadgeList items={["a", "b"]} maxItems={0} />, {
      i18n: { plusNMore: "+ __$1__ more" },
    });
    const badges = Array.from(container.querySelectorAll("[bitbadge]")).map((b) =>
      b.textContent?.trim(),
    );
    expect(badges).toEqual(["+ 2 more"]);
  });
});
