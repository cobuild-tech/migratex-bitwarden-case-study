import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";
import { expect, waitFor } from "storybook/test";

import { Label } from "../form-control/label";
import { FormField } from "../form-field/form-field";

import { useAutofocus } from "./autofocus";
import { Input } from "./input";

export default {
  title: "Component Library/Form/Autofocus Directive",
} as Meta;

function AutofocusFieldExample() {
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(ref as { current: HTMLElement | null });
  return (
    <FormField label={<Label>Email</Label>}>
      <Input ref={ref} {...{ appautofocus: "" }} />
    </FormField>
  );
}

export const AutofocusField: StoryObj = {
  render: () => <AutofocusFieldExample />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("input")).toHaveFocus());
  },
};
