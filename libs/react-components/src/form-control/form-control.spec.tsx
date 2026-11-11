import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";

import { Checkbox } from "../checkbox/checkbox";
import { ControlState, useControlState } from "../form-field/control-state";
import { Validators } from "../form-field/validators";
import { Hint } from "../hint/hint";
import { RadioButton, RadioInput } from "../radio-button/radio-button";
import { Switch } from "../switch/switch";
import { renderWithServices } from "../test-utils/render-with-services";

import { FormControl, FormControlCard, FormControlGroup } from "./form-control";
import { Label } from "./label";

const i18n = { required: "required", inputRequired: "Input is required." };

function RadioGroupHarness({
  initial,
  onChange,
}: {
  initial?: string;
  onChange?: (v: unknown) => void;
}) {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <FormControlGroup
      as="bit-radio-group"
      name="test"
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    >
      <RadioButton value="first" label={<Label>First</Label>} />
      <RadioButton value="second" label={<Label>Second</Label>} />
      <RadioButton value="third" label={<Label>Third</Label>} />
    </FormControlGroup>
  );
}

describe("radio group (ported from radio-group / radio-button specs)", () => {
  it("selects the element matching the value", () => {
    renderWithServices(<RadioGroupHarness initial="second" />, { i18n });
    const [first, second, third] = screen.getAllByRole("radio");
    expect(first).not.toBeChecked();
    expect(second).toBeChecked();
    expect(third).not.toBeChecked();
    expect(second).toHaveAttribute("name", "test");
  });

  it("selects nothing for an unknown value", () => {
    renderWithServices(<RadioGroupHarness initial="fourth" />, { i18n });
    screen.getAllByRole("radio").forEach((r) => expect(r).not.toBeChecked());
  });

  it("emits the new value when a radio is clicked", () => {
    const onChange = jest.fn();
    renderWithServices(<RadioGroupHarness onChange={onChange} />, { i18n });
    fireEvent.click(screen.getByLabelText("Third"));
    expect(onChange).toHaveBeenCalledWith("third");
    expect(screen.getByLabelText("Third")).toBeChecked();
  });

  it("lays radios out inline by default, as bit-form-control rows", () => {
    renderWithServices(<RadioGroupHarness />, { i18n });
    const button = document.querySelector("bit-radio-button")!;
    expect(button).toHaveClass("tw-inline-block");
    expect(button.querySelector("bit-form-control")).toHaveClass("tw-inline-block", "tw-me-4");
    expect(screen.getAllByRole("radio")[0].id).toMatch(/^bit-radio-button-\d+-input$/);
  });
});

function MultiGroup({
  initial = [],
  validators,
  onChange,
}: {
  initial?: string[];
  validators?: Parameters<typeof useControlState>[0]["validators"];
  onChange?: (v: unknown) => void;
}) {
  const [value, setValue] = useState<string[]>(initial);
  const { state } = useControlState({ value, validators });
  return (
    <FormControlGroup
      label={<Label>Pick</Label>}
      hint={<Hint>Help</Hint>}
      value={value}
      control={state}
      onChange={(v) => {
        setValue(v as string[]);
        onChange?.(v);
      }}
    >
      <FormControl label={<Label>A</Label>}>
        <Checkbox value="a" />
      </FormControl>
      <FormControl label={<Label>B</Label>}>
        <Checkbox value="b" />
      </FormControl>
    </FormControlGroup>
  );
}

describe("FormControlGroup (ported from form-control-group.component.spec.ts)", () => {
  it("multi mode: toggles values and notifies the full array", () => {
    const onChange = jest.fn();
    renderWithServices(<MultiGroup onChange={onChange} />, { i18n });
    fireEvent.click(screen.getByLabelText("A"));
    expect(onChange).toHaveBeenLastCalledWith(["a"]);
    fireEvent.click(screen.getByLabelText("B"));
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    fireEvent.click(screen.getByLabelText("A"));
    expect(onChange).toHaveBeenLastCalledWith(["b"]);
  });

  it("writeValue with an array checks the matching boxes", () => {
    renderWithServices(<MultiGroup initial={["b"]} />, { i18n });
    expect(screen.getByLabelText("A")).not.toBeChecked();
    expect(screen.getByLabelText("B")).toBeChecked();
  });

  it("uses a stacked column in multi mode and a grid when grid is set", () => {
    const { rerender } = renderWithServices(<MultiGroup />, { i18n });
    expect(document.querySelector("fieldset > div > div")).toHaveClass("tw-flex-col");
    rerender(
      <FormControlGroup grid value={[]}>
        <FormControl>
          <Checkbox value="a" />
        </FormControl>
      </FormControlGroup>,
    );
    expect(document.querySelector("bit-form-control-group > div > div")).toHaveClass("tw-grid");
  });

  it("required marker, then the error once touched, then the hint again when valid", () => {
    renderWithServices(<MultiGroup validators={[Validators.required]} />, { i18n });
    expect(screen.getByText("*")).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("A"));
    fireEvent.click(screen.getByLabelText("A"));
    expect(screen.getByText(/Input is required\./)).toBeInTheDocument();
    expect(screen.queryByText("Help")).toBeNull();

    fireEvent.click(screen.getByLabelText("B"));
    expect(screen.queryByText(/Input is required\./)).toBeNull();
  });

  it("disabled group disables its controls", () => {
    renderWithServices(
      <FormControlGroup disabled value={[]}>
        <FormControl label={<Label>A</Label>}>
          <Checkbox value="a" />
        </FormControl>
      </FormControlGroup>,
      { i18n },
    );
    expect(screen.getByLabelText("A")).toBeDisabled();
    expect(document.querySelector("bit-form-control label")).toHaveClass("tw-cursor-auto");
  });

  it("marks touched when focus leaves the group, not when it moves inside", () => {
    const onBlur = jest.fn();
    renderWithServices(
      <FormControlGroup value={[]} onBlur={onBlur}>
        <FormControl label={<Label>A</Label>}>
          <Checkbox value="a" />
        </FormControl>
        <FormControl label={<Label>B</Label>}>
          <Checkbox value="b" />
        </FormControl>
      </FormControlGroup>,
      { i18n },
    );
    fireEvent.blur(screen.getByLabelText("A"), { relatedTarget: screen.getByLabelText("B") });
    expect(onBlur).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByLabelText("B"), { relatedTarget: document.body });
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});

const invalidTouched: ControlState = {
  status: "INVALID",
  touched: true,
  dirty: false,
  errors: { required: true },
  required: false,
  requiredTrue: true,
};

describe("FormControlCard (ported from form-control-card.component.spec.ts)", () => {
  function renderCard(control?: ControlState) {
    return renderWithServices(
      <FormControlCard label={<Label>Card</Label>} hint={<Hint>Card hint</Hint>}>
        <Checkbox control={control} />
      </FormControlCard>,
      { i18n },
    );
  }

  it("labels the input with the card label", () => {
    renderCard();
    const input = screen.getByRole("checkbox");
    const labelId = input.getAttribute("aria-labelledby")!;
    expect(document.getElementById(labelId)).toHaveTextContent("Card");
  });

  it("describes the input with the error element and the hint", () => {
    renderCard({ ...invalidTouched, touched: false });
    const input = screen.getByRole("checkbox");
    const hint = document.querySelector("bit-hint")!;
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(ids).toContain(hint.id);
    expect(ids[0]).toMatch(/-error$/);
    expect(document.getElementById(ids[0])).not.toBeVisible();
  });

  it("shows the error when invalid and touched", () => {
    renderCard(invalidTouched);
    const input = screen.getByRole("checkbox");
    const errorId = input.getAttribute("aria-describedby")!.split(" ")[0];
    expect(document.getElementById(errorId)).toHaveTextContent("Input is required.");
    expect(screen.getByText("*")).toBeInTheDocument();
  });

  it("takes the card title from the label text", () => {
    renderCard();
    expect(document.querySelector("bit-form-control-card label")).toHaveAttribute("title", "Card");
  });
});

describe("FormControl characterization", () => {
  it("shows (required) for requiredTrue and the error below when invalid and touched", () => {
    renderWithServices(
      <FormControl label={<Label>Terms</Label>} hint={<Hint>Read them</Hint>}>
        <Checkbox control={invalidTouched} />
      </FormControl>,
      { i18n },
    );
    expect(screen.getByText("(required)")).toBeInTheDocument();
    expect(screen.queryByText("Read them")).toBeNull();
    expect(document.querySelector("bit-form-control > div")).toHaveTextContent(
      "Input is required.",
    );
  });

  it("label does not truncate inside a form control", () => {
    renderWithServices(
      <FormControl label={<Label>Long</Label>}>
        <Checkbox />
      </FormControl>,
      { i18n },
    );
    expect(screen.getByText("Long")).not.toHaveClass("tw-truncate");
  });

  it("standalone radio input", () => {
    renderWithServices(<RadioInput value="x" />, { i18n });
    expect(screen.getByRole("radio").id).toMatch(/^bit-radio-input-\d+$/);
  });
});

describe("Switch (ported from switch.component.spec.ts)", () => {
  it("follows the selected prop", () => {
    const { rerender } = renderWithServices(<Switch selected={false} />, { i18n });
    expect(screen.getByRole("switch")).not.toBeChecked();
    rerender(<Switch selected />);
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("toggles on click and reports change and touch", () => {
    const onChange = jest.fn();
    const onBlur = jest.fn();
    renderWithServices(<Switch onChange={onChange} onBlur={onBlur} />, { i18n });
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toBeChecked();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(onBlur).toHaveBeenCalled();
  });

  it("reports disabled, required and error state to the form control", () => {
    renderWithServices(
      <FormControl label={<Label>Notify</Label>}>
        <Switch control={{ ...invalidTouched, status: "DISABLED", errors: null }} />
      </FormControl>,
      { i18n },
    );
    expect(document.querySelector("bit-switch")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("(required)")).toBeInTheDocument();
    expect(document.querySelector("bit-form-control label")).toHaveClass("tw-cursor-auto");
  });

  it("does not show an error while untouched", () => {
    renderWithServices(
      <FormControl label={<Label>Notify</Label>}>
        <Switch control={{ ...invalidTouched, touched: false }} />
      </FormControl>,
      { i18n },
    );
    expect(screen.queryByText(/Input is required/)).toBeNull();
  });

  it("is large inside a card", () => {
    renderWithServices(
      <FormControlCard label={<Label>Card</Label>}>
        <Switch />
      </FormControlCard>,
      { i18n },
    );
    expect(document.querySelector("bit-switch span")).toHaveClass("!tw-w-11");
  });
});
