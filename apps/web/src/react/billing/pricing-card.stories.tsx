import type { Meta, StoryObj } from "@storybook/react-vite";

import { PricingCard } from "./pricing-card";

const meta = {
  title: "Web/Billing/Pricing Card (React)",
  component: PricingCard,
  args: {
    title: <h3 className="tw-m-0">Premium</h3>,
    tagline: "Complete online security",
    button: {
      type: "primary",
      text: "Upgrade to Premium",
      icon: { type: "bwi-external-link", position: "after" },
    },
    features: [
      "Built-in authenticator",
      "Secure file storage",
      "Emergency access",
      "Breach monitoring",
      "And more!",
    ],
  },
} satisfies Meta<typeof PricingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** As on the self-hosted premium page: no price, external-link button. */
export const SelfHostedUpgrade: Story = {};

export const WithPrice: Story = {
  args: { price: { amount: 10, cadence: "year" } },
};

export const WithDecimalPriceAndBadge: Story = {
  args: {
    price: { amount: 3.33, cadence: "month", showPerUser: true },
    activeBadge: { text: "Active", variant: "success" },
  },
};
