import { act, fireEvent, screen } from "@testing-library/react";
import { Subject } from "rxjs";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";

import { SubmitForm } from "./async-actions/submit-form";
import { Banner } from "./banner/banner";
import { Button } from "./button/button";
import { Callout, CalloutTypes } from "./callout/callout";
import { Chip, ChipAction } from "./chips/chip";
import { IconButton } from "./icon-button/icon-button";
import { Link } from "./link/link";
import { BUTTON_SPINNER_DELAY_MS } from "./shared/button-styles";
import { renderWithServices } from "./test-utils/render-with-services";

const i18n = {
  loading: "Loading",
  close: "Close",
  warning: "Warning",
  error: "Error",
  callout: "Callout",
  removeItem: "Remove __$1__",
};

/** Lets pending promise callbacks (the action's settle) run. */
const flush = () => act(async () => {});

describe("Button (ported from button.component.spec.ts)", () => {
  function renderButtons(props: { loading?: boolean; disabled?: boolean }) {
    return renderWithServices(
      <>
        <Button type="button" {...props}>
          Button
        </Button>
        <Button as="a" href="#" {...props}>
          Link
        </Button>
        <Button id="disabled" type="button" disabled>
          Button
        </Button>
      </>,
      { i18n },
    );
  }

  it("is not disabled when loading and disabled are false", () => {
    renderButtons({ loading: false, disabled: false });
    const [button] = screen.getAllByRole("button");
    expect(button).not.toHaveAttribute("aria-disabled");
    expect(button).not.toBeDisabled();
    expect(screen.getByRole("link")).not.toHaveAttribute("aria-disabled");
  });

  it("is aria-disabled and not html disabled when disabled is true", () => {
    renderButtons({ disabled: true });
    const [button] = screen.getAllByRole("button");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
  });

  it("is aria-disabled, not html disabled, with the disabled attribute", () => {
    renderButtons({});
    const button = document.querySelector("button#disabled");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
  });

  it("is aria-disabled while loading", () => {
    renderButtons({ loading: true });
    expect(screen.getAllByRole("button")[0]).toHaveAttribute("aria-disabled", "true");
  });
});

describe("Button characterization", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("renders the bitButton attribute, size and block classes", () => {
    renderWithServices(
      <Button type="button" buttonType="primary" size="small" block>
        Save
      </Button>,
      { i18n },
    );
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("bitbutton", "");
    expect(button).toHaveAttribute("bit-aria-disable", "true");
    expect(button).toHaveClass(
      "tw-rounded-xl",
      "tw-w-full",
      "tw-block",
      "tw-px-3",
      "tw-bg-bg-brand",
    );
  });

  it("shows the spinner only after the delay", () => {
    renderWithServices(
      <Button type="button" loading>
        Save
      </Button>,
      { i18n },
    );
    expect(document.querySelector("bit-spinner")).toBeNull();
    act(() => jest.advanceTimersByTime(BUTTON_SPINNER_DELAY_MS));
    expect(document.querySelector("bit-spinner")).not.toBeNull();
    expect(screen.getByText("Save").parentElement).toHaveClass("tw-invisible");
  });

  it("renders start and end icons", () => {
    renderWithServices(
      <Button type="button" startIcon="bwi-plus" endIcon="bwi-angle-down">
        Add
      </Button>,
      { i18n },
    );
    const icons = screen.getByRole("button").querySelectorAll("i");
    expect(icons[0]).toHaveClass("bwi", "bwi-plus");
    expect(icons[1]).toHaveClass("bwi", "bwi-angle-down");
  });
});

describe("async actions", () => {
  it("bitAction: loading until the handler settles, then enabled", async () => {
    let resolve!: () => void;
    const handler = jest.fn(() => new Promise<void>((r) => (resolve = r)));
    renderWithServices(
      <Button type="button" action={handler}>
        Run
      </Button>,
      { i18n },
    );
    const button = screen.getByRole("button");

    fireEvent.click(button);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(button);
    expect(handler).toHaveBeenCalledTimes(1);

    resolve();
    await flush();
    expect(button).not.toHaveAttribute("aria-disabled");
  });

  it("bitAction: logs and shows errors", async () => {
    const validationService = { showError: jest.fn() };
    const logService = { error: jest.fn() };
    renderWithServices(
      <Button
        type="button"
        action={() => {
          throw new Error("boom");
        }}
      >
        Run
      </Button>,
      {
        i18n,
        services: new Map<unknown, unknown>([
          [ValidationService, validationService],
          [LogService, logService],
        ]),
      },
    );

    fireEvent.click(screen.getByRole("button"));
    await flush();

    expect(logService.error).toHaveBeenCalledWith("Async action exception: Error: boom");
    expect(validationService.showError).toHaveBeenCalledWith(new Error("boom"));
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-disabled");
  });

  it("bitAction: does nothing while the button is disabled", () => {
    const handler = jest.fn();
    renderWithServices(<IconButton icon="bwi-trash" label="Delete" disabled action={handler} />, {
      i18n,
    });
    fireEvent.click(screen.getByRole("button"));
    expect(handler).not.toHaveBeenCalled();
  });

  it("bitSubmit + bitFormButton: disables the form and its buttons while submitting", async () => {
    let resolve!: () => void;
    const submit = jest.fn(() => new Promise<void>((r) => (resolve = r)));
    const action = jest.fn();
    renderWithServices(
      <SubmitForm onSubmit={submit}>
        <Button type="submit" formButton>
          Submit
        </Button>
        <Button type="button" formButton action={action}>
          Other
        </Button>
      </SubmitForm>,
      { i18n },
    );
    const [submitButton, otherButton] = screen.getAllByRole("button");

    fireEvent.submit(submitButton.closest("form")!);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submitButton).toHaveAttribute("aria-disabled", "true");
    expect(otherButton).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(otherButton);
    expect(action).not.toHaveBeenCalled();

    fireEvent.submit(submitButton.closest("form")!);
    expect(submit).toHaveBeenCalledTimes(1);

    resolve();
    await flush();
    expect(submitButton).not.toHaveAttribute("aria-disabled");
    expect(otherButton).not.toHaveAttribute("aria-disabled");
  });

  it("bitFormButton + bitAction: blocks submitting while the action runs", async () => {
    let resolve!: () => void;
    const submit = jest.fn();
    renderWithServices(
      <SubmitForm onSubmit={submit}>
        <Button type="submit" formButton>
          Submit
        </Button>
        <Button type="button" formButton action={() => new Promise<void>((r) => (resolve = r))}>
          Other
        </Button>
      </SubmitForm>,
      { i18n },
    );
    const [submitButton, otherButton] = screen.getAllByRole("button");

    fireEvent.click(otherButton);
    expect(submitButton).toHaveAttribute("aria-disabled", "true");
    fireEvent.submit(submitButton.closest("form")!);
    expect(submit).not.toHaveBeenCalled();

    resolve();
    await flush();
    fireEvent.submit(submitButton.closest("form")!);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("bitSubmit: ignores the starting status, like statusChanges", () => {
    const submit = jest.fn();
    renderWithServices(
      <SubmitForm onSubmit={submit} formStatus="DISABLED">
        <button type="submit">Submit</button>
      </SubmitForm>,
      { i18n },
    );
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("bitSubmit: a change to DISABLED blocks submit unless allowDisabledFormSubmit", () => {
    const submit = jest.fn();
    const form = (status: string, allow = false) => (
      <SubmitForm onSubmit={submit} formStatus={status} allowDisabledFormSubmit={allow}>
        <button type="submit">Submit</button>
      </SubmitForm>
    );
    const { rerender } = renderWithServices(form("VALID"), { i18n });
    rerender(form("DISABLED"));
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    expect(submit).not.toHaveBeenCalled();

    // allowDisabledFormSubmit is read at the next status change only.
    rerender(form("DISABLED", true));
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    expect(submit).not.toHaveBeenCalled();
    rerender(form("INVALID", true));
    rerender(form("DISABLED", true));
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("bitSubmit: a status change mid-submit re-enables the form (quirk kept)", async () => {
    const submit = jest.fn(() => new Promise<void>(() => {}));
    const form = (status: string) => (
      <SubmitForm onSubmit={submit} formStatus={status}>
        <Button type="submit" formButton>
          Submit
        </Button>
      </SubmitForm>
    );
    const { rerender } = renderWithServices(form("VALID"), { i18n });
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    rerender(form("INVALID"));
    fireEvent.submit(screen.getByRole("button").closest("form")!);
    expect(submit).toHaveBeenCalledTimes(2);
  });
});

describe("IconButton characterization", () => {
  it("renders the bitIconButton attribute, aria-label and icon", () => {
    renderWithServices(<IconButton icon="bwi-trash" label="Delete" size="xsmall" />, { i18n });
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toHaveAttribute("biticonbutton", "bwi-trash");
    expect(button).toHaveClass("tw-size-6", "tw-rounded", "tw-text-fg-heading");
    expect(button.querySelector("i")).toHaveClass("bwi", "bwi-trash", "!tw-m-0");
    expect(button).not.toHaveAttribute("title");
  });
});

describe("Link characterization", () => {
  it("anchor: inline-flex, no aria-disable", () => {
    renderWithServices(
      <Link href="#" linkType="secondary">
        Docs
      </Link>,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("bitlink", "");
    expect(link).toHaveClass("tw-inline-flex", "tw-text-fg-heading");
    expect(link).not.toHaveAttribute("bit-aria-disable");
  });

  it("button: aria-disabled, not inline-flex", () => {
    renderWithServices(
      <Link as="button" type="button" disabled startIcon="bwi-plus" truncate>
        Add
      </Link>,
    );
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("bit-aria-disable", "true");
    expect(button).not.toBeDisabled();
    expect(button).not.toHaveClass("tw-inline-flex");
    expect(button.querySelector("i")).toHaveClass("bwi-plus", "tw-shrink-0");
    expect(screen.getByText("Add")).toHaveClass("tw-truncate");
  });
});

describe("Chip characterization", () => {
  it("dismisses, with the label as the button's name", () => {
    const onDismiss = jest.fn();
    renderWithServices(<Chip label="Tag" onDismiss={onDismiss} size="small" />, { i18n });
    const button = screen.getByRole("button", { name: "Remove Tag" });
    expect(button).toHaveAttribute("bit-chip-dismiss-button", "");
    expect(button).toHaveClass("tw-size-4");
    expect(document.querySelector("bit-chip")).toHaveClass("tw-pe-0.5", "tw-max-w-52");
    fireEvent.click(button);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("disabled: aria-disabled, no dismiss", () => {
    const onDismiss = jest.fn();
    renderWithServices(<Chip label="Tag" accessibleName="Tag A" disabled onDismiss={onDismiss} />, {
      i18n,
    });
    expect(document.querySelector("bit-chip")).toHaveAttribute("aria-disabled", "true");
    const button = screen.getByRole("button", { name: "Remove Tag A" });
    expect(button).toHaveClass("tw-cursor-not-allowed");
    fireEvent.click(button);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("ChipAction: variant styles and padding without a trailing icon", () => {
    renderWithServices(<ChipAction label="Filter" variant="subtle" />);
    const button = screen.getByRole("button", { name: "Filter" });
    expect(button).toHaveAttribute("bit-chip-action", "");
    expect(button).toHaveClass("tw-bg-bg-secondary", "tw-pe-2");
  });
});

describe("Callout (ported from callout.component.spec.ts)", () => {
  const cases: [CalloutTypes, string | null, string][] = [
    ["success", null, "bwi-check-circle"],
    ["info", null, "bwi-info-circle"],
    ["warning", "Warning", "bwi-exclamation-triangle"],
    ["danger", "Error", "bwi-error"],
    ["subtle", null, "bwi-info-circle"],
  ];

  it.each(cases)("%s: default title and icon", (type, title, icon) => {
    renderWithServices(<Callout type={type}>Body</Callout>, { i18n });
    expect(document.querySelector("bit-icon i, bit-icon")?.outerHTML).toContain(icon);
    if (title) {
      expect(screen.getByRole("complementary")).toHaveAccessibleName(title);
    } else {
      expect(document.querySelector("header")).toBeNull();
    }
  });
});

describe("Callout characterization", () => {
  it("names an untitled callout by its number and type", () => {
    renderWithServices(<Callout type="info">Body</Callout>, { i18n });
    expect(screen.getByRole("complementary").getAttribute("aria-label")).toMatch(
      /^Callout \d+, info$/,
    );
  });

  it("dismiss button only when onDismiss is set", () => {
    const onDismiss = jest.fn();
    const { rerender } = renderWithServices(<Callout title="Hi">Body</Callout>, { i18n });
    expect(screen.queryByRole("button")).toBeNull();
    rerender(
      <Callout title="Hi" onDismiss={onDismiss}>
        Body
      </Callout>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("null icon and null title", () => {
    renderWithServices(
      <Callout type="danger" icon={null} title={null}>
        Body
      </Callout>,
      { i18n },
    );
    expect(document.querySelector("bit-icon")).toBeNull();
    expect(document.querySelector("header")).toBeNull();
  });
});

describe("Banner (ported from banner.component.spec.ts)", () => {
  it("has the status role by default", () => {
    renderWithServices(<Banner>Text</Banner>, { i18n });
    const el = document.querySelector("bit-banner")!.children[0];
    expect(el.getAttribute("role")).toEqual("status");
    expect(el.getAttribute("aria-live")).toEqual("polite");
  });

  it("useAlertRole=false", () => {
    renderWithServices(<Banner useAlertRole={false}>Text</Banner>, { i18n });
    const el = document.querySelector("bit-banner")!.children[0];
    expect(el.getAttribute("role")).toBeNull();
    expect(el.getAttribute("aria-live")).toBeNull();
  });
});

describe("Banner characterization", () => {
  it("follows the VFO1 flag", () => {
    const flag$ = new Subject<boolean>();
    const configService = {
      getFeatureFlag$: jest.fn((flag: FeatureFlag) => {
        expect(flag).toBe(FeatureFlag.VFO1Foundation);
        return flag$;
      }),
    };
    renderWithServices(<Banner>Text</Banner>, {
      i18n,
      services: new Map<unknown, unknown>([[ConfigService, configService]]),
    });
    const host = document.querySelector("bit-banner")!;
    expect(host).toHaveClass("[bit-layout_&]:-tw-mx-8");
    act(() => flag$.next(true));
    expect(host).toHaveClass("[bit-layout_&]:-tw-mx-10");
  });

  it("titled banner: two icon tiles and two close buttons", () => {
    renderWithServices(
      <Banner title="Heads up" onDismiss={() => {}}>
        Text
      </Banner>,
      { i18n },
    );
    expect(document.querySelectorAll("bit-icon-tile")).toHaveLength(2);
    expect(screen.getAllByTestId("bit-banner-close-btn")).toHaveLength(2);
  });
});
