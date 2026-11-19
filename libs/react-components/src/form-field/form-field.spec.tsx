import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChangeEvent, useRef, useState } from "react";

import { Utils } from "@bitwarden/common/platform/misc/utils";

import { Label } from "../form-control/label";
import { Hint } from "../hint/hint";
import { useAutofocus } from "../input/autofocus";
import { Input } from "../input/input";
import { renderWithServices } from "../test-utils/render-with-services";

import { BitForm, DirtyForms, useBitForm } from "./bit-form";
import { ControlState, useBitField, useControlState } from "./control-state";
import { ErrorSummary, formFieldErrorMessage } from "./error";
import { FormField } from "./form-field";
import { PasswordInputToggle } from "./password-input-toggle";
import { forbiddenCharacters, runValidators, trimValidator, Validators } from "./validators";

const i18n = {
  required: "required",
  inputRequired: "Input is required.",
  inputEmail: "Input is not an email address.",
  inputMinLength: "Input must be at least __$1__ characters long.",
  inputMaxLength: "Input must not exceed __$1__ characters in length.",
  inputMinValue: "Input value must be at least __$1__.",
  inputMaxValue: "Input value must not exceed __$1__.",
  inputForbiddenCharacters: "The following characters are not allowed: __$1__",
  inputTrimValidator: "Input must not contain only whitespace.",
  fieldsNeedAttention: "__$1__ field(s) above need your attention.",
  toggleVisibility: "Toggle visibility",
  loading: "Loading",
};

describe("Input in FormField (ported from input.directive.spec.ts)", () => {
  it("sets a generated id on the input and points the label at it", () => {
    renderWithServices(
      <FormField label={<Label>Name</Label>}>
        <Input />
      </FormField>,
      { i18n },
    );
    const input = screen.getByRole("textbox");
    expect(input.id).toMatch(/^bit-form-field-\d+$/);
    expect(screen.getByLabelText("Name")).toBe(input);
  });

  it("generates a unique id for each instance", () => {
    renderWithServices(
      <>
        <FormField label={<Label>A</Label>}>
          <Input />
        </FormField>
        <FormField label={<Label>B</Label>}>
          <Input />
        </FormField>
      </>,
      { i18n },
    );
    const [a, b] = screen.getAllByRole("textbox");
    expect(a.id).not.toEqual(b.id);
  });

  it("uses the provided id, and the label follows it", () => {
    renderWithServices(
      <FormField label={<Label>Name</Label>} controlId="custom-id">
        <Input />
      </FormField>,
      { i18n },
    );
    expect(screen.getByLabelText("Name").id).toBe("custom-id");
  });
});

function ValidatedField({
  validators,
  initial = "",
  hint,
}: {
  validators: Parameters<typeof useControlState>[0]["validators"];
  initial?: string;
  hint?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const { state, markAsTouched } = useControlState({ value, validators });
  return (
    <FormField
      label={<Label>Field</Label>}
      hint={hint ? <Hint>Help</Hint> : undefined}
      control={state}
    >
      <Input
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
        onBlur={markAsTouched}
      />
    </FormField>
  );
}

describe("FormField characterization", () => {
  it("shows the required marker for Validators.required", () => {
    renderWithServices(<ValidatedField validators={[Validators.required]} />, { i18n });
    expect(screen.getByText("*")).toBeInTheDocument();
    expect(screen.getByText("(required)")).toHaveClass("tw-sr-only");
    expect(screen.getByRole("textbox")).toBeRequired();
  });

  it("shows the error after blur, hides it while typing, and describes the input with it", () => {
    renderWithServices(<ValidatedField validators={[Validators.required]} hint />, { i18n });
    const input = screen.getByRole("textbox");
    const hint = document.querySelector("bit-hint")!;
    expect(input).toHaveAttribute("aria-describedby", hint.id);
    expect(input).not.toHaveAttribute("aria-invalid");

    fireEvent.blur(input);
    const error = document.querySelector("bit-error")!;
    expect(error).toHaveTextContent("Input is required.");
    expect(error).toHaveAttribute("aria-live", "assertive");
    expect(input).toHaveAttribute("aria-describedby", error.id);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(document.querySelector("bit-hint")).toBeNull();
    expect(document.querySelector("[bitfieldcontainer]")).toHaveClass("!tw-border-border-danger");

    fireEvent.input(input, { target: { value: "a" } });
    fireEvent.change(input, { target: { value: "a" } });
    expect(document.querySelector("bit-error")).toBeNull();
  });

  it("maps error keys to the CL messages", () => {
    const t = (key: string, ...p: (string | number | undefined)[]) =>
      i18n[key as keyof typeof i18n].replace("__$1__", String(p[0]));
    expect(formFieldErrorMessage(["minlength", { requiredLength: 3 }], t)).toBe(
      "Input must be at least 3 characters long.",
    );
    expect(formFieldErrorMessage(["max", { max: 9 }], t)).toBe("Input value must not exceed 9.");
    expect(formFieldErrorMessage(["forbiddenCharacters", { characters: ["a", "b"] }], t)).toBe(
      "The following characters are not allowed: a, b",
    );
    expect(formFieldErrorMessage(["custom", { message: "Custom" }], t)).toBe("Custom");
    expect(formFieldErrorMessage(["custom", true], t)).toBe("custom,true");
  });

  it("prefix and suffix get the affix classes; icon buttons become small", () => {
    renderWithServices(
      <FormField label={<Label>Pw</Label>} prefix={<span>$</span>} suffix={<PasswordInputToggle />}>
        <Input type="password" />
      </FormField>,
      { i18n },
    );
    expect(screen.getByText("$")).toHaveAttribute("bitprefix", "");
    expect(screen.getByText("$")).toHaveClass("tw-text-fg-body", "tw-transition-colors");
    const toggle = screen.getByRole("button");
    expect(toggle).toHaveClass("tw-size-8");
    expect(toggle).not.toHaveClass("tw-text-fg-body");
  });

  it("readOnly drops the label gap and the content padding", () => {
    renderWithServices(
      <FormField label={<Label>Ro</Label>} readOnly>
        <Input />
      </FormField>,
      { i18n },
    );
    expect(screen.getByRole("textbox")).toHaveAttribute("readonly");
    expect(document.querySelector("[bitfieldcontainer]")).toHaveClass("tw-bg-transparent");
    expect(document.querySelector("[data-default-content]")).not.toHaveClass("tw-px-3");
  });
});

describe("PasswordInputToggle (ported from password-input-toggle.spec.ts)", () => {
  function setup() {
    renderWithServices(
      <FormField label={<Label>Password</Label>} suffix={<PasswordInputToggle />}>
        <Input type="password" />
      </FormField>,
      { i18n },
    );
    return {
      input: screen.getByLabelText("Password") as HTMLInputElement,
      button: screen.getByRole("button", { name: "Toggle visibility" }),
    };
  }

  it("initial state: eye icon, password type, spellcheck untouched", () => {
    const { input, button } = setup();
    expect(button.querySelector("i")).toHaveClass("bwi-eye");
    expect(input.type).toBe("password");
    expect(input).not.toHaveAttribute("spellcheck");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("is type=button and never submits the surrounding form", () => {
    const onSubmit = jest.fn((event: { preventDefault: () => void }) => event.preventDefault());
    renderWithServices(
      <form onSubmit={onSubmit}>
        <FormField label={<Label>Password</Label>} suffix={<PasswordInputToggle />}>
          <Input type="password" />
        </FormField>
      </form>,
      { i18n },
    );
    const button = screen.getByRole("button", { name: "Toggle visibility" });
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("toggled: eye-slash icon, text type, spellcheck off", () => {
    const { input, button } = setup();
    fireEvent.click(button);
    expect(button.querySelector("i")).toHaveClass("bwi-eye-slash");
    expect(input.type).toBe("text");
    expect(input).toHaveAttribute("spellcheck", "false");
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("toggled twice: back to password", () => {
    const { input, button } = setup();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button.querySelector("i")).toHaveClass("bwi-eye");
    expect(input.type).toBe("password");
    expect(input).not.toHaveAttribute("spellcheck");
  });
});

describe("validators (ported from forbidden-characters / trim validator specs)", () => {
  it("forbiddenCharacters", () => {
    expect(forbiddenCharacters(["n"])({ value: null })).toBeNull();
    expect(forbiddenCharacters([])({ value: "abc" })).toBeNull();
    expect(forbiddenCharacters(["n", "e"])({ value: "abc" })).toBeNull();
    expect(forbiddenCharacters(["n", "e"])({ value: "name" })).toEqual({
      forbiddenCharacters: { value: "name", characters: ["n", "e"] },
    });
  });

  it("trimValidator", () => {
    const setValue = jest.fn();
    expect(trimValidator({ value: null, setValue })).toBeNull();
    expect(trimValidator({ value: "", setValue })).toBeNull();
    expect(trimValidator({ value: "a", setValue })).toBeNull();
    expect(setValue).not.toHaveBeenCalled();
    expect(trimValidator({ value: "  a", setValue })).toBeNull();
    expect(setValue).toHaveBeenLastCalledWith("a");
    expect(trimValidator({ value: "a  ", setValue })).toBeNull();
    expect(setValue).toHaveBeenLastCalledWith("a");
    expect(trimValidator({ value: "  a  ", setValue })).toBeNull();
    expect(setValue).toHaveBeenLastCalledWith("a");
    expect(trimValidator({ value: "   ", setValue })).toEqual({
      trim: { message: "input is only whitespace" },
    });
  });

  it("Angular Validators semantics", () => {
    expect(runValidators([Validators.required], { value: "" })).toEqual({ required: true });
    expect(runValidators([Validators.requiredTrue], { value: false })).toEqual({ required: true });
    expect(runValidators([Validators.email], { value: "x" })).toEqual({ email: true });
    expect(runValidators([Validators.email], { value: "a@b.co" })).toBeNull();
    expect(runValidators([Validators.minLength(3)], { value: "" })).toBeNull();
    expect(runValidators([Validators.minLength(3)], { value: "ab" })).toEqual({
      minlength: { requiredLength: 3, actualLength: 2 },
    });
    expect(runValidators([Validators.min(2)], { value: "1" })).toEqual({
      min: { min: 2, actual: "1" },
    });
    expect(runValidators([Validators.pattern("[a-z]+")], { value: "A" })).toEqual({
      pattern: { requiredPattern: "^[a-z]+$", actualValue: "A" },
    });
    expect(runValidators([Validators.required, Validators.email], { value: "x" })).toEqual({
      email: true,
    });
  });
});

describe("ErrorSummary characterization", () => {
  const invalid = (touched: boolean, dirty = false): ControlState => ({
    status: "INVALID",
    touched,
    dirty,
    errors: { required: true, email: true },
    required: true,
    requiredTrue: false,
  });

  it("counts every error of touched or dirty controls, nested groups included", () => {
    renderWithServices(
      <ErrorSummary
        controls={{ a: invalid(true), b: invalid(false), group: { c: invalid(false, true) } }}
      />,
      { i18n },
    );
    expect(document.querySelector("bit-error-summary")).toHaveTextContent(
      "4 field(s) above need your attention.",
    );
  });

  it("renders nothing when there are no counted errors", () => {
    renderWithServices(<ErrorSummary controls={{ a: invalid(false) }} />, { i18n });
    expect(document.querySelector("bit-error-summary")).toBeEmptyDOMElement();
  });
});

function RhfForm({ onSubmit }: { onSubmit: (values: { name: string }) => void }) {
  const form = useBitForm<{ name: string }>({ defaultValues: { name: "" } });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required],
  });
  return (
    <BitForm
      form={form}
      onSubmit={() => {
        if (!name.control.errors) {
          onSubmit(form.getValues());
        } else {
          form.markAllAsTouched();
        }
      }}
    >
      <FormField label={<Label>Name</Label>} control={name.control}>
        <Input {...name.field} />
      </FormField>
      <button type="submit">Submit</button>
    </BitForm>
  );
}

describe("react-hook-form binding", () => {
  it("validates, shows errors after markAllAsTouched, and submits values", async () => {
    const onSubmit = jest.fn();
    renderWithServices(<RhfForm onSubmit={onSubmit} />, { i18n });

    await act(async () => fireEvent.submit(screen.getByRole("button").closest("form")!));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.querySelector("bit-error")).toHaveTextContent("Input is required.");

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ada" } });
    expect(DirtyForms.hasDirtyForm()).toBe(true);
    await act(async () => fireEvent.submit(screen.getByRole("button").closest("form")!));
    expect(onSubmit).toHaveBeenCalledWith({ name: "Ada" });
  });
});

function AutofocusInput({ enabled }: { enabled?: boolean; version?: number }) {
  const [el, setEl] = useState<HTMLInputElement | null>(null);
  const ref = { current: el };
  useAutofocus(ref, enabled);
  return <input ref={setEl} data-testid="auto" {...{ bitautofocus: "" }} />;
}

function AutofocusWrapper() {
  const inner = useRef<HTMLInputElement>(null);
  const focusable = useRef({ getFocusTarget: () => inner.current });
  useAutofocus(focusable);
  return <input ref={inner} data-testid="auto-inner" {...{ bitautofocus: "" }} />;
}

describe("useAutofocus (ported from autofocus.directive.spec.ts)", () => {
  it("focuses the element", () => {
    render(<AutofocusInput />);
    expect(screen.getByTestId("auto")).toHaveFocus();
  });

  it("routes focus through a FocusableElement-like wrapper", () => {
    render(<AutofocusWrapper />);
    expect(screen.getByTestId("auto-inner")).toHaveFocus();
  });

  it("retries until document focus settles, then does not steal focus again", () => {
    const hasFocus = jest.spyOn(document, "hasFocus").mockReturnValue(false);
    const { rerender } = render(<AutofocusInput version={0} />);
    const input = screen.getByTestId("auto");
    expect(input).toHaveFocus();

    const other = document.body.appendChild(document.createElement("button"));
    other.focus();
    rerender(<AutofocusInput version={1} />);
    expect(input).toHaveFocus();

    hasFocus.mockReturnValue(true);
    rerender(<AutofocusInput version={2} />);
    other.focus();
    rerender(<AutofocusInput version={3} />);
    expect(other).toHaveFocus();
    other.remove();
    hasFocus.mockRestore();
  });

  it("does not focus when disabled", () => {
    render(<AutofocusInput enabled={false} />);
    expect(screen.getByTestId("auto")).not.toHaveFocus();
  });

  it("does not focus on a mobile browser", () => {
    jest.replaceProperty(Utils, "isMobileBrowser", true);
    render(<AutofocusInput />);
    expect(screen.getByTestId("auto")).not.toHaveFocus();
    jest.restoreAllMocks();
  });
});
