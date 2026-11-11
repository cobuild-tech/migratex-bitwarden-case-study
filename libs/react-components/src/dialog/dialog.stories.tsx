import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { Button } from "../button/button";
import { withServices } from "../../.storybook/story-services";
import { Dialog } from "./dialog";
import { useDialogData, useDialogRef } from "./dialog-context";
import { DialogHost, ReactDialogService } from "./dialog-service";

type Animal = { animal: string };

function DialogContent({ size = "default" }: { size?: "small" | "default" | "large" }) {
  const ref = useDialogRef();
  const data = useDialogData<Animal>();
  return (
    <Dialog
      title={
        size === "default" ? "Dialog Title" : `${size[0].toUpperCase()}${size.slice(1)} Drawer`
      }
      size={size}
      footer={
        <>
          <Button
            buttonType="primary"
            onClick={(): void => {
              void ref.close();
            }}
          >
            Save
          </Button>
          <Button
            onClick={(): void => {
              void ref.close();
            }}
          >
            Cancel
          </Button>
        </>
      }
    >
      Dialog body text goes here.
      <br />
      Animal: {data.animal}
    </Dialog>
  );
}

function StackedContent() {
  const ref = useDialogRef();
  const level = useDialogData<{ level: number }>().level;
  return (
    <Dialog
      title={`Level ${level} Drawer`}
      footer={
        <Button
          buttonType="primary"
          onClick={(): void => {
            void ref.close();
          }}
        >
          Done
        </Button>
      }
    >
      <div className="tw-flex tw-flex-col tw-gap-4 tw-items-start">
        <span>This is level {level} of the drawer stack.</span>
        {level < 3 && (
          <Button onClick={() => ref.stack(StackedContent, { data: { level: level + 1 } })}>
            Open Level {level + 1}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function Story({
  mode = "dialog",
}: {
  mode?: "dialog" | "locked" | "drawer" | "small" | "large" | "stacked" | "simple";
}) {
  const [service] = useState(() => new ReactDialogService());
  const open = () => {
    if (mode === "simple") {
      void service.openSimpleDialog({
        title: "Alert Dialog",
        content: "Message Content",
        type: "warning",
      });
    } else if (mode === "drawer" || mode === "small" || mode === "large") {
      void service.openDrawer(() => <DialogContent size={mode === "drawer" ? "default" : mode} />, {
        data: { animal: "panda" },
      });
    } else if (mode === "stacked") {
      void service
        .openDrawer(StackedContent, { data: { level: 1 } })
        .then((ref) => ref?.stack(StackedContent, { data: { level: 2 } }));
    } else {
      service.open(DialogContent, { data: { animal: "panda" }, disableClose: mode === "locked" });
    }
  };
  return (
    <>
      <Button onClick={open}>Open {mode}</Button>
      <DialogHost service={service} />
    </>
  );
}

const meta = {
  title: "Component Library/Dialogs/Service (React)",
  component: Story,
  decorators: [
    withServices({
      i18n: {
        close: "Close",
        back: "Back",
        yes: "Yes",
        no: "No",
        cancel: "Cancel",
        loading: "Loading",
      },
    }),
  ],
} satisfies Meta<typeof Story>;
export default meta;
type StoryType = StoryObj<typeof meta>;

export const Default: StoryType = {};
export const NonDismissable: StoryType = { args: { mode: "locked" } };
export const Drawer: StoryType = { args: { mode: "drawer" } };
export const DrawerSmall: StoryType = { args: { mode: "small" } };
export const DrawerLarge: StoryType = { args: { mode: "large" } };
export const DrawerStacked: StoryType = { args: { mode: "stacked" } };
export const Simple: StoryType = { args: { mode: "simple" } };
