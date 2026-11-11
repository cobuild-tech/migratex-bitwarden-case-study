import type { Meta, StoryObj } from "@storybook/react-vite";
import { createElement, useState } from "react";
import { delay, of } from "rxjs";

import { Button } from "../button/button";
import { IconButton } from "../icon-button/icon-button";
import { FunctionReturningAwaitable } from "./async-action";

export default {
  title: "Component Library/Async Actions/Standalone",
} as Meta;

type Story = StoryObj;

/** The Angular stories render inside an example component's host element; keep the same tag. */
function Example({
  tag,
  makeAction,
}: {
  tag: string;
  makeAction: (setDone: () => void) => FunctionReturningAwaitable;
}) {
  const [statusEmoji, setStatusEmoji] = useState<string | undefined>(
    tag === "app-observable-example" || tag === "app-rejected-promise-example" ? undefined : "🟡",
  );
  const action = makeAction(() => setStatusEmoji("🟢"));
  return createElement(
    tag,
    null,
    <Button type="button" buttonType="primary" action={action} className="tw-me-2">
      Perform action {statusEmoji}
    </Button>,
    <IconButton
      type="button"
      label="Delete"
      icon="bwi-trash"
      buttonType="dangerGhost"
      action={action}
    />,
  );
}

const waitThen = (ms: number) => (done: () => void) => async () => {
  await new Promise<void>((resolve) => {
    setTimeout(() => {
      resolve();
      done();
    }, ms);
  });
};

export const UsingPromise: Story = {
  render: () => <Example tag="app-promise-example" makeAction={waitThen(5000)} />,
};

export const UsingObservable: Story = {
  render: () => (
    <Example
      tag="app-observable-example"
      makeAction={() => () => of("fake observable").pipe(delay(2000))}
    />
  ),
};

export const RejectedPromise: Story = {
  render: () => (
    <Example
      tag="app-rejected-promise-example"
      makeAction={() => async () => {
        await new Promise<void>((_resolve, reject) => {
          setTimeout(() => reject(new Error("Simulated error")), 2000);
        });
      }}
    />
  ),
};

export const ActionResolvesQuickly: Story = {
  render: () => <Example tag="app-action-resolves-quickly" makeAction={waitThen(50)} />,
};
