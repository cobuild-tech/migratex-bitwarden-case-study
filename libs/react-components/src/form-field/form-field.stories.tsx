import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChangeEvent, ReactNode, useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Badge } from "../badge/badge";
import { Button } from "../button/button";
import { Card } from "../card/card";
import { Label } from "../form-control/label";
import { Hint as HintText } from "../hint/hint";
import { Icon } from "../icon/icon";
import { IconButton } from "../icon-button/icon-button";
import { Input } from "../input/input";
import { Link } from "../link/link";
import { Section } from "../section/section";
import { Select as AdvancedSelectControl } from "../select/select";
import { Typography } from "../typography/typography";

import { useControlState } from "./control-state";
import { FormField } from "./form-field";
import { PasswordInputToggle } from "./password-input-toggle";
import { ValidatorFn, Validators } from "./validators";

export default {
  title: "Component Library/Form/Field",
  component: FormField,
  decorators: [
    withServices({
      i18n: {
        selectPlaceholder: "-- Select --",
        required: "required",
        inputRequired: "Input is required.",
        inputEmail: "Input is not an email-address.",
        toggleVisibility: "Toggle visibility",
        loading: "Loading",
      },
    }),
  ],
} as Meta;

type Story = StoryObj;

/** A `formControlName` stand-in: an input bound to local state with Angular-style validators. */
function Bound({
  id,
  label,
  hint,
  validators,
  required,
  size,
  prefix,
  suffix,
  inlineEnd,
  type,
  placeholder,
}: {
  id?: string;
  label: ReactNode;
  hint?: ReactNode;
  validators?: ValidatorFn[];
  required?: boolean;
  size?: "base" | "large";
  prefix?: ReactNode;
  suffix?: ReactNode;
  inlineEnd?: ReactNode;
  type?: "number" | "date";
  placeholder?: string;
}) {
  const [value, setValue] = useState("");
  const { state, markAsTouched } = useControlState({ value, validators });
  return (
    <FormField
      id={id}
      label={label}
      hint={hint}
      control={state}
      required={required}
      size={size}
      prefix={prefix}
      suffix={suffix}
      inlineEnd={inlineEnd}
    >
      <Input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
        onBlur={markAsTouched}
      />
    </FormField>
  );
}

const moreInfo = (
  <Link href="#" startIcon="bwi-question-circle" aria-label="More info" title="More info"></Link>
);

export const Default: Story = {
  render: () => (
    <form>
      <Bound label={<Label>Label</Label>} hint={<HintText>Optional Hint</HintText>} />
    </form>
  ),
};

export const InteractionStates: Story = {
  render: () => (
    <form>
      <Bound label={<Label>Default</Label>} />
      <Bound id="hover-field" label={<Label>Hover</Label>} />
      <Bound id="focus-field" label={<Label>Focus</Label>} />
      <Bound id="hover-focus-field" label={<Label>Hover + Focus</Label>} />
    </form>
  ),
  play: async ({ canvasElement }) => {
    const getContainer = (id: string) => canvasElement.querySelector(`#${id} [bitfieldcontainer]`);

    getContainer("hover-field")?.classList.add("tw-test-hover");
    getContainer("focus-field")?.querySelector("input")?.classList.add("tw-test-focus-visible");

    const hoverFocus = getContainer("hover-focus-field");
    hoverFocus?.classList.add("tw-test-hover");
    hoverFocus?.querySelector("input")?.classList.add("tw-test-focus-visible");
  },
};

export const Large: Story = {
  render: () => (
    <form>
      <Bound
        size="large"
        required
        validators={[Validators.required]}
        label={<Label>Label</Label>}
        placeholder="Placeholder"
        prefix={<span>$</span>}
        suffix={<span>USD</span>}
      />
    </form>
  ),
};

export const LabelWithIcon: Story = {
  render: () => (
    <form>
      <Bound
        validators={[Validators.required]}
        label={<Label end={moreInfo}>Label</Label>}
        hint={<HintText>Optional Hint</HintText>}
      />
    </form>
  ),
};

export const LongLabel: Story = {
  render: () => (
    <form style={{ width: "200px" }}>
      <Bound
        validators={[Validators.required]}
        label={
          <Label>Hello I am a very long label with lots of very cool helpful information</Label>
        }
        hint={<HintText>Optional Hint</HintText>}
      />
      <Bound
        validators={[Validators.required]}
        label={
          <Label end={moreInfo}>
            Hello I am a very long label with lots of very cool helpful information{" "}
          </Label>
        }
        hint={<HintText>Optional Hint</HintText>}
      />
    </form>
  ),
};

export const Required: Story = {
  render: () => (
    <>
      <FormField label={<Label>Label</Label>} required>
        <Input placeholder="Placeholder" />
      </FormField>
      <Bound
        validators={[Validators.required]}
        label={<Label>FormControl</Label>}
        placeholder="Placeholder"
      />
    </>
  ),
};

export const HiddenLabel: Story = {
  render: () => (
    <div className="tw-flex tw-items-center tw-gap-2">
      <FormField
        disableMargin
        className="tw-w-44"
        label={<Label className="tw-sr-only">Rows per page</Label>}
      >
        <AdvancedSelectControl
          items={[
            { value: 10, label: "10 rows per page" },
            { value: 25, label: "25 rows per page" },
          ]}
        />
      </FormField>
      <IconButton type="button" icon="bwi-angle-left" size="small" label="Previous" />
      <IconButton type="button" icon="bwi-angle-right" size="small" label="Next" />
    </div>
  ),
};

export const Hint: Story = {
  render: () => (
    <Bound
      validators={[Validators.required]}
      label={<Label>FormControl</Label>}
      placeholder="Placeholder"
      hint={<HintText>Long hint text</HintText>}
    />
  ),
};

export const Inactive: Story = {
  render: () => (
    <FormField label={<Label>Label</Label>}>
      <Input placeholder="Placeholder" disabled />
    </FormField>
  ),
};

const lorem =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.";

export const Readonly: Story = {
  render: () => (
    <>
      <FormField label={<Label>Input</Label>} readOnly>
        <Input defaultValue="Foobar" />
      </FormField>

      <FormField
        label={<Label>Input</Label>}
        readOnly
        suffix={[
          <PasswordInputToggle key="toggle" type="button" {...{ label: "Toggle password" }} />,
          <IconButton key="clone" type="button" icon="bwi-clone" label="Clone Input" />,
        ]}
      >
        <Input type="password" defaultValue="Foobar" />
      </FormField>

      <FormField label={<Label>Textarea</Label>} readOnly>
        <Input as="textarea" rows={4} defaultValue={lorem} />
      </FormField>

      <FormField label={<Label>Textarea short</Label>} readOnly>
        <Input as="textarea" rows={1} defaultValue="Lorem ipsum dolor sit ametroident" />
      </FormField>

      <div className="tw-p-4 tw-mt-10 tw-border-2 tw-border-solid tw-border-black tw-bg-background-alt">
        <Typography as="h2" variant="h2">
          Inside card
        </Typography>
        <Section>
          <Card>
            <FormField label={<Label>Input</Label>} readOnly>
              <Input defaultValue="Foobar" />
            </FormField>

            <FormField
              label={<Label>Input</Label>}
              readOnly
              suffix={[
                <PasswordInputToggle key="toggle" type="button" />,
                <IconButton key="clone" type="button" icon="bwi-clone" label="Clone Input" />,
              ]}
            >
              <Input type="password" defaultValue="Foobar" />
            </FormField>

            <FormField
              label={
                <Label
                  end={
                    <Badge slot="end" variant="success">
                      Premium
                    </Badge>
                  }
                >
                  Textarea{" "}
                </Label>
              }
              readOnly
            >
              <Input
                as="textarea"
                rows={3}
                className="tw-resize-none"
                defaultValue={"Row1\nRow2\nRow3"}
              />
            </FormField>

            <FormField label={<Label>Sans margin</Label>} readOnly disableMargin>
              <Input defaultValue="Foobar" />
            </FormField>
          </Card>
        </Section>
      </div>
    </>
  ),
};

export const InputGroup: Story = {
  render: () => (
    <Bound
      required
      validators={[Validators.required]}
      label={<Label>Label</Label>}
      placeholder="Placeholder"
      prefix={<span>$</span>}
      suffix={<span>USD</span>}
    />
  ),
};

export const InlineEndButton: Story = {
  render: () => (
    <FormField
      label={<Label>Allowed domains</Label>}
      hint={<HintText>Comma-separated list of email domains.</HintText>}
      inlineEnd={
        <Button type="button" buttonType="primary" slot="inline-end">
          Save
        </Button>
      }
    >
      <Input placeholder="example.com" />
    </FormField>
  ),
};

export const ButtonInputGroup: Story = {
  render: () => (
    <FormField
      label={
        <Label
          end={
            <Link
              href="#"
              slot="end"
              startIcon="bwi-question-circle"
              title="More info"
              aria-label="More info"
            ></Link>
          }
        >
          Label{" "}
        </Label>
      }
      prefix={<Icon name="bwi-star" ariaLabel="Favorite Label" />}
      suffix={[
        <IconButton key="1" type="button" icon="bwi-eye" label="Hide Label" />,
        <IconButton key="2" type="button" icon="bwi-clone" label="Clone Label" />,
        <IconButton key="3" type="button" icon="bwi-ellipsis-v" label="Menu Label" />,
      ]}
    >
      <Input placeholder="Placeholder" />
    </FormField>
  ),
};

export const DangerButtonInputGroup: Story = {
  render: () => (
    <FormField
      label={<Label>Label</Label>}
      suffix={
        <IconButton type="button" icon="bwi-minus-circle" buttonType="dangerGhost" label="Remove" />
      }
    >
      <Input placeholder="Placeholder" />
    </FormField>
  ),
};

export const InactiveButtonInputGroup: Story = {
  render: () => (
    <FormField
      label={<Label>Label</Label>}
      prefix={<IconButton type="button" icon="bwi-star" disabled label="Favorite Label" />}
      suffix={[
        <IconButton key="1" type="button" icon="bwi-eye" disabled label="Hide Label" />,
        <IconButton key="2" type="button" icon="bwi-clone" disabled label="Clone Label" />,
        <IconButton key="3" type="button" icon="bwi-ellipsis-v" disabled label="Menu Label" />,
      ]}
    >
      <Input placeholder="Placeholder" disabled />
    </FormField>
  ),
};

export const PartiallyInactiveButtonInputGroup: Story = {
  render: () => (
    <FormField
      label={<Label>Label</Label>}
      suffix={[
        <IconButton key="1" type="button" icon="bwi-eye" label="Hide Label" />,
        <IconButton key="2" type="button" icon="bwi-clone" label="Clone Label" />,
        <IconButton key="3" type="button" icon="bwi-ellipsis-v" disabled label="Menu Label" />,
      ]}
    >
      <Input placeholder="Placeholder" disabled />
    </FormField>
  ),
};

export const Select: Story = {
  render: () => (
    <FormField label={<Label>Label</Label>}>
      <Input as="select">
        <option>Select</option>
        <option>Other</option>
      </Input>
    </FormField>
  ),
};

function BoundAdvancedSelect({ size = "base" }: { size?: "base" | "large" }) {
  const [value, setValue] = useState<string | null>();
  return (
    <FormField label={<Label>Label</Label>} size={size}>
      <AdvancedSelectControl
        value={value}
        onChange={setValue}
        items={[
          { label: "Option 1", value: "value1" },
          { label: "Option 2", value: "value2" },
        ]}
      />
    </FormField>
  );
}

export const AdvancedSelect: Story = { render: () => <BoundAdvancedSelect /> };
export const LargeAdvancedSelect: Story = {
  render: () => <BoundAdvancedSelect size="large" />,
};

export const NumberInput: Story = {
  render: () => (
    <Bound
      type="number"
      label={<Label>Amount</Label>}
      placeholder="0"
      suffix={<span>USD</span>}
      hint={<HintText>Enter a numeric value.</HintText>}
    />
  ),
};

export const DateInput: Story = {
  render: () => (
    <Bound type="date" label={<Label>Date</Label>} hint={<HintText>Select a date</HintText>} />
  ),
};

const short = "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";

export const Textarea: Story = {
  render: () => (
    <>
      <FormField
        label={<Label>Textarea</Label>}
        hint={<HintText>{short}</HintText>}
        suffix={<IconButton type="button" icon="bwi-clone" label="Clone Label" />}
      >
        <Input as="textarea" rows={4} defaultValue={short} />
      </FormField>
      <FormField
        label={<Label>Textarea disabled</Label>}
        hint={<HintText>{short}</HintText>}
        suffix={<IconButton type="button" icon="bwi-clone" label="Clone Label" />}
      >
        <Input as="textarea" rows={4} disabled defaultValue={short} />
      </FormField>
      <FormField
        label={<Label>Textarea readonly</Label>}
        readOnly
        hint={<HintText>{short}</HintText>}
        suffix={<IconButton type="button" icon="bwi-clone" label="Clone Label" />}
      >
        <Input as="textarea" rows={4} defaultValue={short} />
      </FormField>
    </>
  ),
};
