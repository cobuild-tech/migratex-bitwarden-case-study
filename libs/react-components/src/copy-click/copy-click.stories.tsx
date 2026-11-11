import type { Meta, StoryObj } from "@storybook/react-vite";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { StoryServices } from "../../.storybook/story-services";
import { FormField } from "../form-field/form-field";
import { IconButton, IconButtonProps } from "../icon-button/icon-button";
import { Input } from "../input/input";
import { ReactToastService, ToastService } from "../toast/toast-service";

import { CopyClickOptions, useCopyClick } from "./copy-click";

const services = new Map<unknown, unknown>([
  [ToastService, new ReactToastService()],
  [
    PlatformUtilsService,
    {
       
      copyToClipboard: (text: string) => console.log(`"${text}" copied to clipboard`),
    },
  ],
]);

export default {
  title: "Component Library/Copy Click Directive",
  decorators: [
    (Story) => (
      <StoryServices services={services}>
        <Story />
      </StoryServices>
    ),
  ],
} as Meta;

type Story = StoryObj;

/** `button[bitIconButton][appCopyClick]`. */
function CopyButton({
  copy,
  ...props
}: Omit<IconButtonProps, "icon"> & { copy: CopyClickOptions }) {
  const onCopy = useCopyClick(copy);
  return <IconButton {...props} icon="bwi-clone" onClick={onCopy} />;
}
// A suffix icon button, so the form field makes it small as it does `bitIconButton`.
CopyButton.rendersIconButton = true;

const field = (copy: CopyClickOptions) => (
  <FormField label="API Key" suffix={<CopyButton type="button" label="Copy" copy={copy} />}>
    <Input disabled defaultValue={copy.value} />
  </FormField>
);

export const Default: Story = {
  render: () => field({ value: "testValue123" }),
};

export const WithDefaultToast: Story = {
  render: () => field({ value: "testValue123", showToast: true }),
};

export const WithCustomToastVariant: Story = {
  render: () => field({ value: "testValue123", showToast: "info" }),
};

export const WithCustomValueLabel: Story = {
  render: () => field({ value: "testValue123", showToast: true, valueLabel: "API Key" }),
};
