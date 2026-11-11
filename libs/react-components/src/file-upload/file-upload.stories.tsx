import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Label } from "../form-control/label";
import { useControlState } from "../form-field/control-state";
import { Validators } from "../form-field/validators";
import { Hint } from "../hint/hint";

import { FileUpload } from "./file-upload";
import { createMockFile, erroredControl } from "./story-helpers";

export default {
  title: "Component Library/Form/File Upload",
  component: FileUpload,
  decorators: [
    withServices({
      i18n: {
        chooseFile: "Choose File",
        noFileSelected: "No file selected",
        fileChosen: "File chosen __$1__",
        required: "required",
        inputRequired: "Input is required.",
      },
    }),
  ],
  args: { accept: "" },
} as Meta<typeof FileUpload>;

type Story = StoryObj<{ accept: string }>;

const hint = <Hint>SVG, PNG, JPG or GIF (MAX. 800x400px)</Hint>;

function Bound({
  accept,
  initial = null,
  disabled,
  withHint = true,
}: {
  accept: string;
  initial?: File | null;
  disabled?: boolean;
  withHint?: boolean;
}) {
  const [file, setFile] = useState<File | null>(initial);
  return (
    <FileUpload
      accept={accept}
      value={file}
      onChange={setFile}
      disabled={disabled}
      label={<Label>Upload file</Label>}
      hint={withHint ? hint : undefined}
    />
  );
}

function RequiredUpload({ accept }: { accept: string }) {
  const [file, setFile] = useState<File | null>(null);
  const { state, markAsTouched } = useControlState({
    value: file,
    validators: [Validators.required],
  });
  return (
    <FileUpload
      accept={accept}
      value={file}
      onChange={setFile}
      onBlur={markAsTouched}
      control={state}
      label={<Label>Upload file</Label>}
      hint={hint}
    />
  );
}

export const Default: Story = {
  render: (args) => <Bound accept={args.accept} />,
  args: { accept: ".png,.jpg,.gif,.svg" },
};

export const Required: Story = {
  render: (args) => <RequiredUpload accept={args.accept} />,
  args: { accept: ".png,.jpg,.gif,.svg" },
};

export const WithError: Story = {
  render: (args) => (
    <FileUpload
      accept={args.accept}
      value={null}
      control={erroredControl("File is too large")}
      label={<Label>Upload file</Label>}
      hint={hint}
    />
  ),
  args: { accept: ".png,.jpg,.gif,.svg" },
};

export const Disabled: Story = {
  render: (args) => <Bound accept={args.accept} disabled />,
  args: { accept: ".png,.jpg,.gif,.svg" },
};

export const LongFileName: Story = {
  render: (args) => (
    <Bound
      accept={args.accept}
      withHint={false}
      initial={createMockFile(
        "annual-report-2024-final-version-reviewed-and-approved-by-all-stakeholders.pdf",
        2_400_000,
      )}
    />
  ),
  args: { accept: ".pdf" },
};
