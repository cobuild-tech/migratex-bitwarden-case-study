import { render, screen } from "@testing-library/react";

import { Berry } from "./berry/berry";
import { BaseCard, Card, CardContent, SegmentedCard } from "./card/card";
import { Container } from "./container/container";
import { Hint } from "./hint/hint";
import { ProgressBar, ProgressBarLockup } from "./progress/progress-bar";
import { Section, SectionHeader } from "./section/section";
import { Skeleton, SkeletonGroup, SkeletonText } from "./skeleton/skeleton";
import { Spinner } from "./spinner/spinner";
import { StatusLockup } from "./status-lockup/status-lockup";
import { renderWithServices } from "./test-utils/render-with-services";
import { Typography } from "./typography/typography";

// Characterization tests written against the Angular templates; none of these had Angular specs.

describe("Typography", () => {
  it("keeps the bittypography attribute and applies margins unless noMargin", () => {
    const { rerender } = render(
      <Typography as="h2" variant="h3">
        Title
      </Typography>,
    );
    const el = screen.getByText("Title");
    expect(el.tagName).toBe("H2");
    expect(el).toHaveAttribute("bittypography", "h3");
    expect(el).toHaveClass("!tw-text-xl", "tw-mb-2");

    rerender(
      <Typography as="h2" variant="h3" noMargin>
        Title
      </Typography>,
    );
    expect(screen.getByText("Title")).not.toHaveClass("tw-mb-2");
  });
});

describe("Berry", () => {
  const host = (c: HTMLElement) => c.querySelector("bit-berry")!;

  it("shows a count, capped by maxDigits", () => {
    const { container, rerender } = render(<Berry value={5} />);
    expect(host(container)).toHaveTextContent("5");

    rerender(<Berry value={150} maxDigits={2} />);
    expect(host(container)).toHaveTextContent("99+");
    expect(host(container)).toHaveClass("tw-px-1.5");
  });

  it("hides an empty count berry", () => {
    const { container } = render(<Berry value={0} />);
    expect(host(container)).toHaveClass("!tw-hidden");
  });

  it("shows a status dot with no text", () => {
    const { container } = render(<Berry type="status" value={3} variant="contrast" />);
    expect(host(container)).toHaveTextContent("");
    expect(host(container)).toHaveClass("tw-h-2", "tw-bg-bg-primary", "tw-text-fg-heading");
    expect(host(container)).not.toHaveClass("!tw-hidden");
  });
});

describe("Spinner", () => {
  it("labels itself 'loading' by default", () => {
    renderWithServices(<Spinner />, { i18n: { loading: "Loading" } });
    expect(screen.getByText("Loading")).toHaveClass("tw-sr-only");
  });

  it("uses a custom title, or none when empty", () => {
    const { container, rerender } = renderWithServices(<Spinner title="Saving" size="sm" />);
    expect(screen.getByText("Saving")).toBeInTheDocument();
    expect(container.querySelector("bit-spinner > div")).toHaveClass("tw-size-4");

    rerender(<Spinner title="" />);
    expect(container.querySelector(".tw-sr-only")).toBeNull();
  });
});

describe("Skeleton", () => {
  it("rounds by edge shape", () => {
    const { container } = render(<Skeleton edgeShape="circle" className="tw-h-8" />);
    expect(container.querySelector("bit-skeleton")).toHaveClass("tw-block", "tw-h-8");
    expect(container.querySelector("bit-skeleton > div")).toHaveClass("tw-rounded-full");
  });

  it("makes the last of several text lines a third wide", () => {
    const { container } = render(<SkeletonText lines={3} />);
    const lines = container.querySelectorAll("bit-skeleton");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toHaveClass("tw-w-full");
    expect(lines[2]).toHaveClass("tw-w-1/3");
    expect(lines[2]).not.toHaveClass("tw-w-full");
  });

  it("keeps a single text line full width", () => {
    const { container } = render(<SkeletonText />);
    expect(container.querySelector("bit-skeleton")).toHaveClass("tw-w-full");
  });

  it("places group slots", () => {
    render(
      <SkeletonGroup start={<i>s</i>} end={<i>e</i>}>
        m
      </SkeletonGroup>,
    );
    expect(screen.getByText("s").parentElement).toHaveTextContent("sm");
  });
});

describe("Hint", () => {
  it("gets a unique bit-hint id", () => {
    const { container } = render(
      <>
        <Hint>a</Hint>
        <Hint>b</Hint>
      </>,
    );
    const [a, b] = Array.from(container.querySelectorAll("bit-hint"));
    expect(a.id).toMatch(/^bit-hint-\d+$/);
    expect(a.id).not.toBe(b.id);
  });
});

describe("ProgressBar", () => {
  const i18n = { progressBar: "Progress bar", percentageCompleted: "__$1__% complete" };

  it("clamps the value and describes itself", () => {
    renderWithServices(<ProgressBar value={140} />, { i18n });
    const bar = screen.getByRole("progressbar");

    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar.style.width).toBe("100%");
    expect(screen.getByText("100% complete").tagName).toBe("BIT-HINT");
    expect(bar).toHaveAccessibleName(/^Progress bar \d+$/);
  });

  it("uses a visible label, a custom start and hides the start hint", () => {
    const { rerender } = renderWithServices(
      <ProgressBar value={-5} label="Uploading" start="custom" end="end" />,
      { i18n },
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("progressbar")).toHaveAccessibleName("Uploading");
    expect(screen.getByText("Uploading")).toHaveClass("!tw-mb-1");
    expect(screen.getByText("custom")).toBeInTheDocument();

    rerender(<ProgressBar hideStartHint />);
    expect(screen.queryByText(/complete/)).toBeNull();
  });

  it("renders inside a lockup", () => {
    renderWithServices(
      <ProgressBarLockup title="Importing" progressBar={<ProgressBar value={10} />} />,
      { i18n },
    );
    expect(screen.getByText("Importing")).toHaveAttribute("bittypography", "h2");
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});

describe("StatusLockup", () => {
  it("shrinks to small when its container is narrower than md", () => {
    // jsdom measures every box as 0 wide, so a base lockup always resolves to small.
    render(<StatusLockup title="Nothing here" />);
    const h3 = screen.getByText("Nothing here");
    expect(h3).toHaveClass("tw-text-sm");
    expect(h3.parentElement!.parentElement).toHaveClass("tw-max-w-[480px]");
  });

  it("stays base when its container is wide enough", () => {
    const spy = jest
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 1000 } as DOMRect);
    render(<StatusLockup title="Nothing here" />);
    expect(screen.getByText("Nothing here")).toHaveClass("tw-text-base");
    spy.mockRestore();
  });
});

describe("Cards, section and container", () => {
  it("render the CL host tags with their classes", () => {
    const { container } = render(
      <Container>
        <Section>
          <SectionHeader end="end">
            <h2>Head</h2>
          </SectionHeader>
          <Card>card</Card>
          <BaseCard>base</BaseCard>
          <SegmentedCard>
            <CardContent>one</CardContent>
          </SegmentedCard>
        </Section>
        <Section disableMargin>plain</Section>
      </Container>,
    );

    expect(container.querySelector("bit-container > div")).toHaveClass("tw-max-w-4xl");
    expect(container.querySelector("bit-section > section")).toHaveClass("tw-mb-5");
    expect(container.querySelectorAll("bit-section > section")[1].className).toBe("");
    expect(container.querySelector("bit-section-header")).toHaveClass("has-[+_bit-card]:tw-pb-1");
    expect(container.querySelector("bit-card")).toHaveClass("tw-rounded-xl", "tw-p-4");
    expect(container.querySelector("bit-base-card")).toHaveClass("tw-rounded-xl");
    expect(container.querySelector("bit-card-segmented")).toHaveClass("tw-divide-y");
    expect(container.querySelector("bit-card-content > div")).toHaveClass("tw-p-4");
  });
});

describe("host attributes", () => {
  it("passes consumer attributes through to the host element", () => {
    const { container } = render(
      <>
        <Section data-testid="section" />
        <Skeleton aria-label="loading row" />
        <Berry value={1} id="berry" />
      </>,
    );
    expect(screen.getByTestId("section").tagName).toBe("BIT-SECTION");
    expect(container.querySelector("bit-skeleton")).toHaveAttribute("aria-label", "loading row");
    expect(container.querySelector("#berry")!.tagName).toBe("BIT-BERRY");
  });
});
