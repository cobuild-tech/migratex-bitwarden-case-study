import type { Meta, StoryObj } from "@storybook/react-vite";
import { ReactNode, useState } from "react";

import { LockIcon } from "@bitwarden/assets/svg";

import { withServices } from "../../.storybook/story-services";
import { FormControl, FormControlCard, FormControlGroup } from "../form-control/form-control";
import { Label } from "../form-control/label";
import { useControlState } from "../form-field/control-state";
import { ValidatorFn, Validators } from "../form-field/validators";
import { Hint } from "../hint/hint";
import { Svg } from "../svg/svg";

import { RadioInput } from "./radio-button";

export default {
  title: "Component Library/Form/Radio Button",
  component: FormControlGroup,
  decorators: [
    withServices({
      i18n: {
        required: "required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email-address.",
      },
    }),
  ],
} as Meta;

type Story = StoryObj;

/** `<bit-form-control-group formControlName="radio">` with `new FormControl(0)`. */
function Group({
  label,
  hint,
  block,
  grid,
  validators,
  children,
}: {
  label: string;
  hint?: string;
  block?: boolean;
  grid?: boolean;
  validators?: ValidatorFn[];
  children: ReactNode;
}) {
  const [value, setValue] = useState<unknown>(0);
  const { state } = useControlState({ value, validators });
  return (
    <form>
      <FormControlGroup
        name="radio"
        value={value}
        onChange={setValue}
        control={state}
        block={block}
        grid={grid}
        label={<Label>{label}</Label>}
        hint={hint ? <Hint>{hint}</Hint> : undefined}
      >
        {children}
      </FormControlGroup>
    </form>
  );
}

const inlineRows = (disabled = false) =>
  ["First", "Second", "Third"].map((name, i) => (
    <FormControl key={name} inline disableMargin label={<Label>{name}</Label>}>
      <RadioInput value={i} disabled={disabled} />
    </FormControl>
  ));

const ordinals = ["first", "second", "third"];

const blockRows = () =>
  ["First", "Second", "Third"].map((name, i) => (
    <FormControl
      key={name}
      disableMargin
      label={<Label>{name}</Label>}
      hint={<Hint>{`This is a hint for the ${ordinals[i]} option`}</Hint>}
    >
      <RadioInput value={i} />
    </FormControl>
  ));

export const Inline: Story = {
  render: () => <Group label="Group of radio buttons">{inlineRows()}</Group>,
};

export const InlineHint: Story = {
  render: () => (
    <Group label="Group of radio buttons" hint="This is a hint for the radio group">
      {inlineRows()}
    </Group>
  ),
};

export const Block: Story = {
  render: () => (
    <Group label="Group of radio buttons" block>
      {blockRows()}
    </Group>
  ),
};

export const BlockHint: Story = {
  render: () => (
    <Group label="Group of radio buttons" block hint="This is a hint for the radio group">
      {blockRows()}
    </Group>
  ),
};

export const Required: Story = {
  render: () => (
    <Group label="Group of radio buttons" validators={[Validators.required]}>
      {inlineRows()}
    </Group>
  ),
};

export const Inactive: Story = {
  render: () => <Group label="Group of radio buttons">{inlineRows(true)}</Group>,
};

const cards = (disabled = false) =>
  ["A", "B", "C"].map((name, i) => (
    <FormControlCard key={name} label={<Label>{`Option ${name}`}</Label>}>
      <RadioInput value={i} disabled={disabled} />
    </FormControlCard>
  ));

export const FormControlCard_: Story = {
  // Keep the Angular story title while avoiding the imported component's identifier.
  // eslint-disable-next-line storybook/no-redundant-story-name
  name: "Form Control Card",
  render: () => (
    <Group label="Select an option" block hint="Choose one of the options above.">
      {cards()}
    </Group>
  ),
};

export const InactiveFormControlCard: Story = {
  render: () => (
    <Group label="Select an option" block hint="Choose one of the options above.">
      {cards(true)}
    </Group>
  ),
};

const gridHints = ["first", "second", "third", "fourth"];

export const FormControlCardGroupGrid: Story = {
  render: () => (
    <Group label="Select an option" grid hint="Choose one of the options above.">
      {["A", "B", "C", "D"].map((name, i) => (
        <FormControlCard
          key={name}
          label={<Label>{`Option ${name}`}</Label>}
          hint={<Hint>{`The ${gridHints[i]} available option`}</Hint>}
        >
          <RadioInput value={i} />
        </FormControlCard>
      ))}
    </Group>
  ),
};

export const FormControlCardGroupGridLongLabels: Story = {
  render: () => (
    <Group label="Select an option" grid>
      <FormControlCard label={<Label>A password manager with an extremely long vendor name</Label>}>
        <RadioInput value={0} />
      </FormControlCard>
      <FormControlCard label={<Label>Supercalifragilisticexpialidocious</Label>}>
        <RadioInput value={1} />
      </FormControlCard>
      <FormControlCard
        title="Custom tooltip text"
        label={<Label>Option with an overridden title</Label>}
      >
        <RadioInput value={2} />
      </FormControlCard>
      <FormControlCard label={<Label>Option D</Label>}>
        <RadioInput value={3} />
      </FormControlCard>
    </Group>
  ),
};

export const FormControlCardCustomSlot: Story = {
  render: () => (
    <Group
      label="Select an option"
      block
      hint={'Each card projects a custom SVG via slot="start".'}
    >
      {["A", "B", "C"].map((name, i) => (
        <FormControlCard
          key={name}
          start={
            <Svg
              slot="start"
              content={LockIcon}
              aria-hidden="true"
              className="tw-w-9 tw-text-fg-brand"
            />
          }
          label={<Label>{`Option ${name}`}</Label>}
        >
          <RadioInput value={i} />
        </FormControlCard>
      ))}
    </Group>
  ),
};
