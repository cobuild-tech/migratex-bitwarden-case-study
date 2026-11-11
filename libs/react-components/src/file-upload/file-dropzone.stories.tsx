import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { withServices } from "../../.storybook/story-services";
import { Label } from "../form-control/label";
import { useControlState } from "../form-field/control-state";
import { Validators } from "../form-field/validators";
import { Hint } from "../hint/hint";

import { FileDropzone } from "./file-upload";
import { createMockFile, erroredControl } from "./story-helpers";

export default {
  title: "Component Library/Form/File Dropzone",
  component: FileDropzone,
  decorators: [
    withServices({
      i18n: {
        maxFileSizeParam: "Max. File Size: __$1__MB",
        chooseFiles: "Choose files",
        clickToUploadOrDragAndDrop: "Click to upload or drag and drop",
        fileAdded: "File added: __$1__",
        filesAdded: "__$1__ files added: __$2__",
        fileRemoved: "File removed: __$1__",
        oneFileUploaded: "1 file uploaded",
        filesUploaded: "__$1__ files uploaded",
        uploadedFiles: "Uploaded files",
        delete: "Delete",
        required: "required",
        inputRequired: "Input is required.",
      },
    }),
  ],
  args: { maxFileSize: 30, multiple: false, accept: "" },
} as Meta<typeof FileDropzone>;

type Args = { maxFileSize: number; multiple: boolean; accept: string };
type Story = StoryObj<Args>;

const hint = <Hint>SVG, PNG, JPG or GIF (MAX. 800x400px)</Hint>;

function Bound({
  args,
  initial = [],
  disabled,
  withHint = true,
  label = "Upload file",
}: {
  args: Args;
  initial?: File[];
  disabled?: boolean;
  withHint?: boolean;
  label?: string;
}) {
  const [files, setFiles] = useState<File[]>(initial);
  return (
    <FileDropzone
      maxFileSize={args.maxFileSize}
      multiple={args.multiple}
      accept={args.accept}
      value={files}
      onChange={setFiles}
      disabled={disabled}
      label={<Label>{label}</Label>}
      hint={withHint ? hint : undefined}
    />
  );
}

function RequiredDropzone({ args }: { args: Args }) {
  const [files, setFiles] = useState<File[]>([]);
  const { state, markAsTouched } = useControlState({
    value: files,
    validators: [Validators.required],
  });
  return (
    <FileDropzone
      maxFileSize={args.maxFileSize}
      multiple={args.multiple}
      accept={args.accept}
      value={files}
      onChange={setFiles}
      onBlur={markAsTouched}
      control={state}
      label={<Label>Upload file</Label>}
    />
  );
}

export const Default: Story = {
  render: (args) => <Bound args={args} />,
  args: {},
};

export const MultipleFiles: Story = {
  ...Default,
  args: { multiple: true },
};

export const Required: Story = {
  render: (args) => <RequiredDropzone args={args} />,
  args: {},
};

export const Disabled: Story = {
  render: (args) => <Bound args={args} disabled />,
  args: {},
};

export const WithError: Story = {
  render: (args) => (
    <FileDropzone
      maxFileSize={args.maxFileSize}
      multiple={args.multiple}
      accept={args.accept}
      value={[]}
      control={erroredControl("File is too large")}
      label={<Label>Upload file</Label>}
      hint={hint}
    />
  ),
  args: {},
};

export const LongFileNames: Story = {
  render: (args) => (
    <Bound
      args={{ ...args, accept: "" }}
      withHint={false}
      label="Upload files"
      initial={[
        createMockFile(
          "annual-report-2024-final-version-reviewed-and-approved-by-all-stakeholders.pdf",
          2_400_000,
        ),
        createMockFile("my-super-long-backup-archive-without-an-extension", 48_000_000),
        createMockFile("client-data-export-q4-2024-north-america-region-full-dataset.csv", 150_000),
      ]}
    />
  ),
  args: { multiple: true },
};

export const WithFiles: Story = {
  render: (args) => (
    <Bound
      args={args}
      initial={[
        createMockFile("image.png", 2_400_000),
        createMockFile("document.pdf", 150_000),
        createMockFile("archive.zip", 48_000_000),
      ]}
    />
  ),
  args: { multiple: true },
};
