import { DragEvent, MouseEvent, ReactNode, useEffect, useRef, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { Button } from "../button/button";
import { ControlState, controlHasError } from "../form-field/control-state";
import { useFormField } from "../form-field/form-field-context";
import { FormField, nextFormFieldId } from "../form-field/form-field";
import { IconButton } from "../icon-button/icon-button";
import { IconTile } from "../icon-tile/icon-tile";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";
import { announce } from "../shared/live-announcer";

const LEADING_CHARS = 8;
const MIN_TRAILING_CHARS = 8;
const EXT_BUFFER = 4;

const splitFilename = (name: string): { leading: string; middle: string; trailing: string } => {
  const dotIndex = name.lastIndexOf(".");
  const extLength = dotIndex > 0 ? name.length - dotIndex : 0;
  const trailingChars = Math.max(MIN_TRAILING_CHARS, extLength + EXT_BUFFER);

  // Short names fit whole; keeping them in one span avoids a needless split.
  if (name.length <= LEADING_CHARS + trailingChars) {
    return { leading: name, middle: "", trailing: "" };
  }

  const lastStart = name.length - trailingChars;
  return {
    leading: name.slice(0, LEADING_CHARS),
    middle: name.slice(LEADING_CHARS, lastStart),
    trailing: name.slice(lastStart),
  };
};

export type FileNameProps = HostAttributes & { name: string; className?: string };

/** `<bit-file-name>`: a file name truncated in the middle, keeping its extension visible. */
export function FileName({ name, className, ...rest }: FileNameProps) {
  const parts = splitFilename(name);
  return (
    <bit-file-name {...rest} className={cx(className, "tw-flex tw-overflow-hidden tw-min-w-0")}>
      <span className="tw-contents tw-text-sm" title={name}>
        <span className="tw-flex-none">{parts.leading}</span>
        <span className="tw-truncate tw-min-w-0">{parts.middle}</span>
        <span className="tw-flex-none">{parts.trailing}</span>
      </span>
    </bit-file-name>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB"];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const size = bytes / Math.pow(k, i);

  return `${Number.isInteger(size) ? size : size.toFixed(1)} ${units[i]}`;
}

let nextListId = 0;

export type FileListProps = HostAttributes & {
  files?: File[];
  /** Hides the delete buttons. */
  disabled?: boolean;
  onFileRemoved?: (file: File) => void;
  className?: string;
  /** Receives the delete buttons, in order, so a parent can move focus to one. */
  deleteButtonsRef?: { current: (HTMLButtonElement | null)[] };
};

/** `<bit-file-list>`: attached files with name, size and a delete button. */
export function FileList({
  files = [],
  disabled = false,
  onFileRemoved,
  className,
  deleteButtonsRef,
  ...rest
}: FileListProps) {
  const { t } = useI18n();
  const [labelId] = useState(() => `bit-file-list-${nextListId++}-label`);

  return (
    <bit-file-list {...rest} className={cx(className, "tw-block")}>
      {files.length > 0 && (
        <>
          <span id={labelId} className="tw-sr-only">
            {t("uploadedFiles")}
          </span>
          <ul aria-labelledby={labelId} className="tw-list-none tw-p-0 tw-m-0">
            {files.map((file, i) => (
              <li
                key={i}
                className="tw-flex tw-items-center tw-gap-3 tw-py-2 tw-border-b tw-border-border-light"
              >
                <IconTile icon="bwi-file" variant="gray" size="sm" />
                <div className="tw-flex tw-flex-col tw-flex-1 tw-min-w-0">
                  <FileName name={file.name} />
                  <span className="tw-text-xs tw-text-muted">{formatFileSize(file.size)}</span>
                </div>
                {!disabled && (
                  <IconButton
                    ref={(el: HTMLButtonElement | null) => {
                      if (deleteButtonsRef) {
                        deleteButtonsRef.current[i] = el;
                      }
                    }}
                    type="button"
                    icon="bwi-trash"
                    buttonType="dangerGhost"
                    size="small"
                    label={[t("delete"), file.name].join(" ")}
                    onClick={() => onFileRemoved?.(file)}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </bit-file-list>
  );
}

type FileControlProps<V> = {
  /** The selected file(s). Uncontrolled when omitted. */
  value?: V;
  onChange?: (value: V) => void;
  /** Marks the control touched. */
  onBlur?: () => void;
  control?: ControlState;
  disabled?: boolean;
  /** Accepted file types, comma separated. A browser hint only, not validation. */
  accept?: string;
  /** `<bit-label>`, required. */
  label: ReactNode;
  /** `<bit-hint>` */
  hint?: ReactNode;
  id?: string;
  className?: string;
};

export type FileUploadProps = FileControlProps<File | null>;

function ChooseFileButton({
  inputId,
  statusId,
  disabled,
  onClick,
  onBlur,
  className,
  ...rest
}: {
  inputId: string;
  statusId: string;
  disabled: boolean;
  onClick: () => void;
  onBlur: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const field = useFormField();
  const ids = [field?.hintId, field?.ariaDescribedBy, statusId].filter(Boolean);
  const describedBy = [...new Set(ids)].join(" ") || undefined;
  return (
    <button
      {...rest}
      type="button"
      id={inputId}
      aria-describedby={describedBy}
      aria-disabled={disabled || undefined}
      className={cx(
        className,
        "tw-whitespace-nowrap tw-border-0 tw-bg-transparent tw-py-2 tw-text-sm tw-cursor-pointer aria-disabled:tw-cursor-not-allowed",
        disabled && "tw-text-fg-inactive",
      )}
      onClick={onClick}
      onBlur={onBlur}
    >
      {t("chooseFile")}
    </button>
  );
}

/**
 * `<bit-file-upload>`: a single-file picker in a `FormField`. Its value is a `File`, or `null`.
 * For several files use `FileDropzone`.
 */
export function FileUpload({
  value,
  onChange,
  onBlur,
  control,
  disabled: disabledInput = false,
  accept = "",
  label,
  hint,
  id: idProp,
  className,
}: FileUploadProps) {
  const { t } = useI18n();
  const [generatedId] = useState(nextFormFieldId);
  const id = idProp ?? generatedId;
  const inputId = `${id}-button`;
  const statusId = `${inputId}-status`;
  const fileInputId = `${inputId}-input`;
  const fileInput = useRef<HTMLInputElement>(null);
  const [ownFile, setOwnFile] = useState<File | null>(null);
  const file = value !== undefined ? value : ownFile;
  const disabled = disabledInput || control?.status === "DISABLED";
  const fileName = file?.name;

  const openPicker = () => {
    if (disabled) {
      return;
    }
    const input = fileInput.current;
    if (input) {
      input.value = ""; // clear before opening so the same file can be re-selected
      input.click();
    }
  };

  return (
    <bit-file-upload id={id} className={cx(className, "tw-block")}>
      <FormField
        label={label}
        hint={hint}
        control={control}
        controlId={id}
        labelForId={inputId}
        prefix={
          <ChooseFileButton
            inputId={inputId}
            statusId={statusId}
            disabled={disabled}
            onClick={openPicker}
            onBlur={() => onBlur?.()}
          />
        }
      >
        {/* Clickable so the whole field opens the picker; keyboard users use the button. */}
        <div
          className={cx(
            "tw-flex tw-size-full tw-items-center",
            !disabled && "tw-cursor-pointer",
            disabled && "tw-cursor-not-allowed",
          )}
          onClick={openPicker}
        >
          {fileName ? (
            <FileName name={fileName} className="tw-text-sm" />
          ) : (
            <span
              className={cx(
                "tw-text-sm",
                !disabled && "tw-text-fg-body-subtle",
                disabled && "tw-text-fg-inactive",
              )}
            >
              {t("noFileSelected")}
            </span>
          )}
        </div>

        {/* Hidden native input, invoked programmatically by the button. */}
        <input
          ref={fileInput}
          type="file"
          id={fileInputId}
          aria-labelledby={inputId}
          className="tw-sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept={accept}
          disabled={disabled || undefined}
          onChange={(event) => {
            const input = event.target;
            if (!input.files?.length) {
              return;
            }
            onBlur?.();
            setOwnFile(input.files[0]);
            onChange?.(input.files[0]);
          }}
        />

        <span id={statusId} className="tw-sr-only" aria-live="polite" aria-atomic="true">
          {fileName ? t("fileChosen", fileName) : t("chooseFile")}
        </span>
      </FormField>
    </bit-file-upload>
  );
}

export type FileDropzoneProps = FileControlProps<File[]> & {
  /** Maximum file size in MB, shown as a hint. Not validation. */
  maxFileSize?: number;
  multiple?: boolean;
};

/**
 * `<bit-file-dropzone>`: drag-and-drop or click to add files, in a `FormField`. Its value is
 * always a `File[]` (`[]` for none).
 */
export function FileDropzone({
  value,
  onChange,
  onBlur,
  control,
  disabled: disabledInput = false,
  accept = "",
  maxFileSize,
  multiple = false,
  label,
  hint,
  id: idProp,
  className,
}: FileDropzoneProps) {
  const { t } = useI18n();
  const [generatedId] = useState(nextFormFieldId);
  const id = idProp ?? generatedId;
  const inputId = `${id}-input`;
  const statusId = `${inputId}-status`;
  const maxFileSizeId = `${inputId}-size`;
  const instructionsId = `${inputId}-instructions`;

  const fileInput = useRef<HTMLInputElement>(null);
  const deleteButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [ownFiles, setOwnFiles] = useState<File[]>([]);
  // writeValue: a single-file dropzone keeps only the first file.
  const incoming = value !== undefined ? (value ?? []) : ownFiles;
  const files = multiple ? incoming : incoming.slice(0, 1);
  const disabled = disabledInput || control?.status === "DISABLED";
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepth = useRef(0);
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);

  // After a removal, focus the next delete button, or the input when the list is now empty.
  useEffect(() => {
    if (pendingFocusIndex === null) {
      return;
    }
    if (files.length === 0) {
      fileInput.current?.focus();
    } else {
      deleteButtons.current[Math.min(pendingFocusIndex, files.length - 1)]?.focus();
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPendingFocusIndex(null);
  }, [pendingFocusIndex, files.length]);

  const setFiles = (next: File[]) => {
    setOwnFiles(next);
    onChange?.(next);
  };

  const filesUploadedStatus =
    files.length === 0
      ? ""
      : files.length === 1
        ? t("oneFileUploaded")
        : t("filesUploaded", String(files.length));

  const addFiles = (newFiles: File[]) => {
    const added = multiple ? newFiles : newFiles.slice(0, 1);
    onBlur?.();
    setFiles(multiple ? [...files, ...added] : added);
    if (added.length === 1) {
      void announce(t("fileAdded", added[0].name), "assertive");
    } else if (added.length > 1) {
      void announce(
        t("filesAdded", String(added.length), added.map((f) => f.name).join(", ")),
        "assertive",
      );
    }
  };

  const onRemove = (file: File) => {
    if (disabled) {
      return;
    }
    const removedIndex = files.indexOf(file);
    if (removedIndex < 0) {
      return;
    }
    setFiles(files.filter((f) => f !== file));
    void announce(t("fileRemoved", file.name), "assertive");
    setPendingFocusIndex(removedIndex);
  };

  const stop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <bit-file-dropzone id={id} className={cx(className, "tw-block")}>
      <FormField
        label={label}
        control={control}
        controlId={id}
        labelForId={inputId}
        customInput={
          <DropzoneArea
            hasError={controlHasError(control)}
            disabled={disabled}
            isDragOver={isDragOver}
            onClick={() => {
              if (!disabled) {
                fileInput.current?.click();
              }
            }}
            onDragEnter={(event) => {
              // Cancel before the disabled check: only a cancelled drag makes this a drop target;
              // otherwise the browser would navigate to the dropped file.
              stop(event);
              if (disabled) {
                return;
              }
              dragDepth.current += 1;
              setIsDragOver(true);
            }}
            onDragOver={(event) => {
              stop(event);
              if (disabled && event.dataTransfer != null) {
                // Keep the "not allowed" cursor so the disabled state still reads correctly.
                event.dataTransfer.dropEffect = "none";
              }
            }}
            onDragLeave={(event) => {
              stop(event);
              if (disabled) {
                return;
              }
              dragDepth.current -= 1;
              if (dragDepth.current <= 0) {
                dragDepth.current = 0;
                setIsDragOver(false);
              }
            }}
            onDrop={(event) => {
              stop(event);
              dragDepth.current = 0;
              setIsDragOver(false);
              if (disabled || !event.dataTransfer?.files.length) {
                return;
              }
              addFiles(Array.from(event.dataTransfer.files));
            }}
            input={
              <DropzoneInput
                ref={fileInput}
                inputId={inputId}
                accept={accept}
                multiple={multiple}
                disabled={disabled}
                instructionsId={instructionsId}
                maxFileSizeId={maxFileSize != null ? maxFileSizeId : undefined}
                statusId={files.length > 0 ? statusId : undefined}
                onClick={(event) => {
                  // The programmatic click from the area would bubble back and reopen the picker.
                  event.stopPropagation();
                  if (disabled) {
                    return;
                  }
                  // Reset at click time so re-selecting the same file still fires `change`.
                  (event.target as HTMLInputElement).value = "";
                }}
                onChange={(input) => {
                  if (disabled) {
                    return;
                  }
                  if (input.files?.length) {
                    addFiles(Array.from(input.files));
                  }
                }}
                onBlur={() => onBlur?.()}
              />
            }
            instructions={
              <div className="tw-flex tw-flex-col tw-items-center tw-gap-1">
                <span
                  id={instructionsId}
                  className={cx(
                    "tw-text-sm tw-font-medium",
                    !disabled && "tw-text-fg-body-subtle",
                    disabled && "tw-text-fg-inactive",
                  )}
                >
                  {t("clickToUploadOrDragAndDrop")}
                </span>
                {maxFileSize != null && (
                  <span
                    id={maxFileSizeId}
                    className={cx(
                      "tw-text-xs",
                      !disabled && "tw-text-fg-body-subtle",
                      disabled && "tw-text-fg-inactive",
                    )}
                  >
                    {t("maxFileSizeParam", maxFileSize)}
                  </span>
                )}
              </div>
            }
            after={
              <>
                <span id={statusId} className="tw-sr-only">
                  {filesUploadedStatus}
                </span>
                {/* Hint sits between the drop area and the file list. */}
                {hint}
                <FileList
                  files={files}
                  disabled={disabled}
                  onFileRemoved={onRemove}
                  deleteButtonsRef={deleteButtons}
                />
              </>
            }
          />
        }
      />
    </bit-file-dropzone>
  );
}

const dropzoneBase =
  "tw-flex tw-flex-col tw-items-center tw-gap-4 tw-py-10 tw-border tw-border-dashed tw-rounded-xl tw-transition-colors tw-bg-bg-secondary focus-within:tw-border-transparent focus-within:tw-ring focus-within:tw-ring-offset-0 focus-within:tw-ring-border-focus";

function DropzoneArea({
  hasError,
  disabled,
  isDragOver,
  onClick,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  input,
  instructions,
  after,
}: {
  hasError: boolean;
  disabled: boolean;
  isDragOver: boolean;
  onClick: () => void;
  onDragEnter: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  input: ReactNode;
  instructions: ReactNode;
  after: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div {...{ bitcustominput: "" }}>
      <div
        className={cx(
          dropzoneBase,
          disabled
            ? "tw-text-fg-inactive tw-border-border-base !tw-cursor-not-allowed"
            : hasError
              ? "tw-border-border-danger tw-cursor-pointer"
              : isDragOver
                ? "tw-border-border-strong tw-cursor-pointer"
                : "tw-border-border-strong tw-cursor-pointer hover:tw-bg-bg-quaternary",
        )}
        onClick={onClick}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {input}
        {instructions}
        <Button
          type="button"
          buttonType="primary"
          size="small"
          tabIndex={-1}
          className="tw-pointer-events-none"
          disabled={disabled}
        >
          {t("chooseFiles")}
        </Button>
      </div>
      {after}
    </div>
  );
}

function DropzoneInput({
  ref,
  inputId,
  accept,
  multiple,
  disabled,
  instructionsId,
  maxFileSizeId,
  statusId,
  onClick,
  onChange,
  onBlur,
}: {
  ref: { current: HTMLInputElement | null };
  inputId: string;
  accept: string;
  multiple: boolean;
  disabled: boolean;
  instructionsId: string;
  maxFileSizeId: string | undefined;
  statusId: string | undefined;
  onClick: (event: MouseEvent<HTMLInputElement>) => void;
  onChange: (input: HTMLInputElement) => void;
  onBlur: () => void;
}) {
  const field = useFormField();
  // The instruction, the hint, the size limit, the field's error target, and the status region.
  const ids = [
    instructionsId,
    field?.hintId,
    maxFileSizeId,
    field?.ariaDescribedBy,
    statusId,
  ].filter(Boolean);
  const describedBy = [...new Set(ids)].join(" ") || undefined;
  return (
    <input
      ref={ref}
      id={inputId}
      type="file"
      className="tw-sr-only tw-pointer-events-none"
      accept={accept}
      multiple={multiple}
      disabled={disabled || undefined}
      aria-describedby={describedBy}
      onClick={onClick}
      onChange={(event) => onChange(event.target)}
      onBlur={onBlur}
    />
  );
}
