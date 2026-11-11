import type { Meta, StoryObj } from "@storybook/react-vite";

import { Skeleton, SkeletonGroup, SkeletonGroupProps, SkeletonText } from "./skeleton";

export default {
  title: "Component Library/Skeleton/Skeleton Group",
  component: SkeletonGroup,
} as Meta<SkeletonGroupProps>;

type Story = StoryObj<SkeletonGroupProps>;

export const Default: Story = {
  render: () => (
    <SkeletonGroup
      start={<Skeleton className="tw-size-8" />}
      end={<SkeletonText lines={1} className="tw-w-1/4" />}
    >
      <SkeletonText lines={2} className="tw-w-1/2" />
    </SkeletonGroup>
  ),
};

export const NoEndSlot: Story = {
  render: () => (
    <SkeletonGroup start={<Skeleton className="tw-size-8" />}>
      <SkeletonText lines={2} className="tw-w-1/2" />
    </SkeletonGroup>
  ),
};

export const NoStartSlot: Story = {
  render: () => (
    <SkeletonGroup end={<SkeletonText lines={1} className="tw-w-1/4" />}>
      <SkeletonText lines={2} className="tw-w-1/2" />
    </SkeletonGroup>
  ),
};

export const CustomContent: Story = {
  render: () => (
    <SkeletonGroup
      start={<Skeleton className="tw-size-12" edgeShape="circle" />}
      end={
        <div className="tw-flex tw-flex-row tw-gap-1">
          <Skeleton className="tw-size-4" />
          <Skeleton className="tw-size-4" />
          <Skeleton className="tw-size-4" />
        </div>
      }
    >
      <SkeletonText lines={3} className="tw-w-full" />
    </SkeletonGroup>
  ),
};
