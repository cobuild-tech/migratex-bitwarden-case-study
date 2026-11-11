import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChangeEvent, useState } from "react";

import { LockIcon } from "@bitwarden/assets/svg";

import { withServices } from "../../.storybook/story-services";
import { Badge } from "../badge/badge";
import { FormControl, FormControlCard, FormControlGroup } from "../form-control/form-control";
import { Label } from "../form-control/label";
import { useControlState } from "../form-field/control-state";
import { Validators } from "../form-field/validators";
import { Hint as HintText } from "../hint/hint";
import { Svg } from "../svg/svg";

import { Checkbox } from "./checkbox";

export default {
  title: "Component Library/Form/Checkbox",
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

// The Angular story's wrapper component renders an `<AppExample>` host.
const AppExample = "app-example" as unknown as "span";

/** The Angular story's `app-example`: a checkbox with `Validators.requiredTrue`. */
function Example({ checked = false, disabled = false }: { checked?: boolean; disabled?: boolean }) {
  const [value, setValue] = useState(checked);
  const { state, markAsTouched } = useControlState({
    value,
    validators: [Validators.requiredTrue],
    disabled,
  });
  return (
    <AppExample>
      <form>
        <FormControl label={<Label>Click me</Label>}>
          <Checkbox
            control={state}
            checked={value}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.checked)}
            onBlur={markAsTouched}
          />
        </FormControl>
      </form>
    </AppExample>
  );
}

/** A plain `formControlName` checkbox. */
function Bound({ initial = false, disabled }: { initial?: boolean; disabled?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <Checkbox
      checked={value}
      disabled={disabled}
      onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.checked)}
    />
  );
}

export const Default: Story = {
  render: () => (
    <>
      <Example />
      <Example checked />
    </>
  ),
};

export const LongLabel: Story = {
  render: () => (
    <form className="tw-w-96">
      <FormControl
        label={
          <Label>
            Lorem ipsum dolor sit amet, consectetur adipiscing elit. Curabitur iaculis consequat
            enim vitae elementum. Ut non odio est.{" "}
          </Label>
        }
      >
        <Bound />
      </FormControl>
      <FormControl
        label={
          <Label
            end={
              <Badge slot="end" variant="success">
                Premium
              </Badge>
            }
          >
            {" "}
            Lorem ipsum dolor sit amet, consectetur adipiscing elit. Curabitur iaculis consequat
            enim vitae elementum. Ut non odio est.{" "}
          </Label>
        }
      >
        <Bound />
      </FormControl>
    </form>
  ),
};

export const Hint: Story = {
  render: () => (
    <form>
      <FormControl
        label={<Label>Really long value that never ends.</Label>}
        hint={
          <HintText>
            {" "}
            Lorem ipsum dolor sit amet, consectetur adipiscing elit. Curabitur iaculis consequat
            enim vitae elementum. Ut non odio est. Duis eu nisi ultrices, porttitor lorem eget,
            ornare libero. Fusce ex ante, consequat ac sem et, euismod placerat tellus.{" "}
          </HintText>
        }
      >
        <Bound />
      </FormControl>
    </form>
  ),
};

export const Inactive: Story = {
  render: () => (
    <>
      <Example disabled />
      <Example checked disabled />
    </>
  ),
};

export const Custom: Story = {
  render: () => (
    <div className="tw-flex tw-flex-col tw-w-32">
      <label className="tw-text-main tw-gap-2 tw-flex tw-items-center tw-justify-between tw-bg-secondary-300 tw-p-2">
        A-Z
        <Checkbox className="tw-me-0" />
      </label>
      <label className="tw-text-main tw-flex tw-items-center tw-justify-between tw-bg-secondary-300 tw-p-2">
        a-z
        <Checkbox className="tw-me-0" />
      </label>
      <label className="tw-text-main tw-flex tw-items-center tw-justify-between tw-bg-secondary-300 tw-p-2">
        0-9
        <Checkbox className="tw-me-0" />
      </label>
    </div>
  ),
};

export const Indeterminate: Story = {
  render: () => (
    <label>
      Indeterminate <Checkbox indeterminate />
    </label>
  ),
};

export const FormControlCard_: Story = {
  // Keep the Angular story title while avoiding the imported component's identifier.
  // eslint-disable-next-line storybook/no-redundant-story-name
  name: "Form Control Card",
  render: () => (
    <form>
      <FormControlCard
        icon="bwi-clock"
        label={<Label>Enable feature</Label>}
        hint={<HintText>Enabling this feature will allow you to do cool things.</HintText>}
      >
        <Bound />
      </FormControlCard>
    </form>
  ),
};

export const FormControlCardCustomSlot: Story = {
  render: () => (
    <form>
      <FormControlCard
        start={
          <Svg
            slot="start"
            content={LockIcon}
            aria-hidden="true"
            className="tw-w-9 tw-text-fg-brand"
          />
        }
        label={<Label>Enable feature</Label>}
        hint={<HintText>Projected via slot="start" — any element works here.</HintText>}
      >
        <Bound />
      </FormControlCard>
    </form>
  ),
};

export const InactiveFormControlCard: Story = {
  render: () => (
    <form>
      <FormControlCard
        icon="bwi-clock"
        label={<Label>Enable feature</Label>}
        hint={<HintText>Enabling this feature will allow you to do cool things.</HintText>}
      >
        <Bound initial disabled />
      </FormControlCard>
    </form>
  ),
};

function FeatureGroup({
  grid,
  touched,
  count,
  icons,
}: {
  grid?: boolean;
  touched?: boolean;
  count: number;
  icons?: boolean;
}) {
  const [value, setValue] = useState<string[]>([]);
  const { state } = useControlState({ value, validators: [Validators.required] });
  const features = ["A", "B", "C", "D"].slice(0, count);
  return (
    <form>
      <FormControlGroup
        grid={grid}
        value={value}
        onChange={(v) => setValue(v as string[])}
        control={{ ...state, touched: touched || state.touched }}
        label={<Label>Checkbox group</Label>}
        hint={<HintText>Choose which features to enable.</HintText>}
      >
        {features.map((f) => (
          <FormControlCard
            key={f}
            icon={icons ? "bwi-envelope" : undefined}
            label={<Label>{`Feature ${f}`}</Label>}
            hint={
              icons || f !== "C" ? (
                <HintText>{`Enables Feature ${f} for your account`}</HintText>
              ) : undefined
            }
          >
            <Checkbox value={`feature${f}`} />
          </FormControlCard>
        ))}
      </FormControlGroup>
    </form>
  );
}

export const FormControlCardGroup: Story = {
  render: () => <FeatureGroup count={3} />,
};

export const FormControlCardGroupGrid: Story = {
  render: () => <FeatureGroup count={4} grid icons />,
};

export const FormControlCardGroupWithValidation: Story = {
  render: () => <FeatureGroup count={3} touched />,
};
