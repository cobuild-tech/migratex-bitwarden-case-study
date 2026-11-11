import type { Meta, StoryObj } from "@storybook/react-vite";
import { useService } from "@bitwarden/react-core";

import { withServices } from "../../.storybook/story-services";
import { Button } from "../button/button";

import { Toast, ToastProps } from "./toast";
import {
  ReactToastService,
  ToastContainer,
  ToastOptions,
  ToastService,
  toastConfig,
} from "./toast-service";

export default {
  title: "Component Library/Toast",
  decorators: [
    withServices({
      i18n: {
        close: "Close",
        success: "Success",
        error: "Error",
        warning: "Warning",
        info: "Info",
        loading: "Loading",
        progressBar: "Progress bar",
      },
      // `ToastModule.forRoot()`
      services: new Map<unknown, unknown>([[ToastService, new ReactToastService()]]),
    }),
  ],
  args: {
    onClose: () => {},
    variant: "info",
    progressWidth: 50,
    title: "",
    message: "Hello Bitwarden!",
  },
} as Meta<ToastProps>;

type Story = StoryObj<ToastProps>;

export const Default: Story = {
  render: (args) => (
    <div className="tw-min-w tw-max-w-[--bit-toast-width]">
      <Toast {...args} />
    </div>
  ),
};

export const Variants: Story = {
  render: (args) => (
    <div className="tw-flex tw-flex-col tw-min-w tw-max-w-[--bit-toast-width] tw-gap-2">
      <Toast {...args} variant="success" />
      <Toast {...args} variant="info" />
      <Toast {...args} variant="warning" />
      <Toast {...args} variant="error" />
    </div>
  ),
};

/**
 * Avoid using long messages in toasts.
 */
export const LongContent: Story = {
  ...Default,
  args: {
    title: "Foo",
    message: [
      "Maecenas commodo posuere quam, vel malesuada nulla accumsan ac.",
      "Pellentesque interdum ligula ante, eget bibendum ante lacinia congue.",
    ],
  },
};

function ToastServiceExample({ toastOptions }: { toastOptions: ToastOptions }) {
  const toastService = useService(ToastService);
  return (
    <Button type="button" onClick={() => toastService.showToast(toastOptions)}>
      Show Toast
    </Button>
  );
}

export const Service: StoryObj<ToastOptions> = {
  render: (args) => (
    <>
      {/* The container mirrors how the clients place it, for accurate screen-reader testing. */}
      <ToastContainer />
      <ToastServiceExample toastOptions={args} />
    </>
  ),
  args: {
    title: "",
    message: "Hello Bitwarden!",
    variant: "error",
    timeout: toastConfig.timeOut,
  },
};
