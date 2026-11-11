import type { Meta, StoryObj } from "@storybook/react-vite";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { withServices } from "../../.storybook/story-services";

import { ColorPassword as ColorPasswordComponent } from "./color-password";

const examplePassword = "Wq$Jk😀7jlI  DX#rS5Sdi!z0O ";

export default {
  title: "Component Library/Color Password",
  component: ColorPasswordComponent,
  decorators: [
    withServices({
      i18n: { passwordAnnounceSpace: "space" },
      services: [
        [
          PlatformUtilsService,
          {
             
            copyToClipboard: (text: string) => console.log(`${text} copied to clipboard`),
          },
        ],
      ],
    }),
  ],
  args: { password: examplePassword, showCount: false },
} as Meta<typeof ColorPasswordComponent>;

type Story = StoryObj<typeof ColorPasswordComponent>;

export const ColorPassword: Story = {
  render: (args) => <ColorPasswordComponent {...args} />,
};

export const WrappedColorPassword: Story = {
  render: (args) => (
    <div className="tw-max-w-32">
      <ColorPasswordComponent {...args} />
    </div>
  ),
};

export const ColorPasswordCount: Story = {
  ...ColorPassword,
  args: { password: examplePassword, showCount: true },
};

export const WrappedColorPasswordCount: Story = {
  ...WrappedColorPassword,
  args: { password: examplePassword, showCount: true },
};
