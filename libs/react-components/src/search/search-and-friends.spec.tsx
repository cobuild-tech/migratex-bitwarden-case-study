import { act, fireEvent, screen } from "@testing-library/react";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { Berry } from "../berry/berry";
import { ColorPassword } from "../color-password/color-password";
import { FileDropzone, FileUpload } from "../file-upload/file-upload";
import { Label } from "../form-control/label";
import { ControlState } from "../form-field/control-state";
import { Hint } from "../hint/hint";
import { renderWithServices } from "../test-utils/render-with-services";
import { Toggle, ToggleGroup } from "../toggle-group/toggle-group";
import { TOOLTIP_DELAY_MS } from "../tooltip/tooltip";

import { Search } from "./search";

const i18n = {
  search: "Search",
  resetSearch: "Reset search",
  clearSearchTooltip: "Clear search",
  passwordAnnounceSpace: "space",
  chooseFile: "Choose file",
  chooseFiles: "Choose files",
  noFileSelected: "No file chosen",
  fileChosen: "File chosen: __$1__",
  clickToUploadOrDragAndDrop: "Click to upload or drag and drop",
  maxFileSizeParam: "Max file size: __$1__ MB",
  uploadedFiles: "Uploaded files",
  delete: "Delete",
  required: "required",
  inputRequired: "Input is required.",
  oneFileUploaded: "1 file uploaded",
  filesUploaded: "__$1__ files uploaded",
  fileAdded: "__$1__ added",
  fileRemoved: "__$1__ removed",
  loading: "Loading",
};

const ctrlF = (target: Document | Element = document) =>
  fireEvent.keyDown(target, { key: "f", ctrlKey: true });

describe("Search (ported from search.component.spec.ts)", () => {
  it("⌘/Ctrl+F is a noop without the opt-in", () => {
    renderWithServices(<Search />, { i18n });
    ctrlF();
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
  });

  it("⌘/Ctrl+F focuses the field when opted in", () => {
    renderWithServices(<Search useKeyShortcuts />, { i18n });
    ctrlF();
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("is a noop while disabled, for an unmodified F, and for Cmd+Ctrl+F", () => {
    const { rerender } = renderWithServices(<Search useKeyShortcuts disabled />, { i18n });
    ctrlF();
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
    rerender(<Search useKeyShortcuts />);
    fireEvent.keyDown(document, { key: "f" });
    fireEvent.keyDown(document, { key: "f", ctrlKey: true, metaKey: true });
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
  });

  it("is a noop behind a dialog, and works inside one", () => {
    const dialog = document.createElement("div");
    dialog.className = "cdk-dialog-container";
    document.body.appendChild(dialog);
    renderWithServices(<Search useKeyShortcuts />, { i18n });
    ctrlF();
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
    dialog.remove();

    const inside = document.createElement("div");
    inside.className = "cdk-dialog-container";
    document.body.appendChild(inside);
    renderWithServices(<Search useKeyShortcuts placeholder="inside" />, {
      i18n,
      container: inside,
    });
    ctrlF();
    expect(screen.getByPlaceholderText("inside")).toHaveFocus();
    inside.remove();
  });

  it("Escape clears text and stops propagating; with no text it propagates", () => {
    const onChange = jest.fn();
    const outer = jest.fn();
    renderWithServices(
      <div onKeyDown={outer}>
        <Search onChange={onChange} />
      </div>,
      { i18n },
    );
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(input).toHaveValue("");
    expect(outer).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("a modified Escape is a noop", () => {
    renderWithServices(<Search value="abc" />, { i18n });
    const input = screen.getByRole("searchbox");
    fireEvent.keyDown(input, { key: "Escape", shiftKey: true });
    expect(input).toHaveValue("abc");
  });

  it("hints ⌘/Ctrl+F while empty, Esc once there is text, and advertises the shortcut", () => {
    const { rerender } = renderWithServices(<Search useKeyShortcuts value="" />, { i18n });
    expect(screen.getByRole("searchbox")).toHaveAttribute("aria-keyshortcuts", "Control+f Meta+f");
    expect(document.querySelectorAll("bit-kbd")).toHaveLength(1);
    expect(document.querySelector("bit-kbd")).toHaveTextContent("F");
    rerender(<Search useKeyShortcuts value="x" />);
    expect(document.querySelector("bit-kbd")).toHaveTextContent("Esc");
  });

  it("clear button resets and refocuses", () => {
    renderWithServices(<Search />, { i18n });
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset search" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("shows the clear-search tooltip from bitTooltip", () => {
    jest.useFakeTimers();
    renderWithServices(<Search value="abc" />, { i18n });
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Reset search" }));
    act(() => jest.advanceTimersByTime(TOOLTIP_DELAY_MS));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Clear search");
    jest.useRealTimers();
  });
});

describe("ToggleGroup (ported from toggle-group / toggle specs)", () => {
  it("auto-selects the first toggle when nothing is selected", () => {
    const onSelectedChange = jest.fn();
    renderWithServices(
      <ToggleGroup onSelectedChange={onSelectedChange}>
        <Toggle value="a">A</Toggle>
        <Toggle value="b">B</Toggle>
      </ToggleGroup>,
    );
    expect(onSelectedChange).toHaveBeenCalledWith("a");
    expect(screen.getAllByRole("radio")[0]).toBeChecked();
  });

  it("hides the pill and clamps --active-toggle when nothing matches", () => {
    renderWithServices(
      <ToggleGroup selected="z">
        <Toggle value="a">A</Toggle>
        <Toggle value="b">B</Toggle>
      </ToggleGroup>,
    );
    const host = document.querySelector("bit-toggle-group") as HTMLElement;
    expect(host).toHaveClass("after:tw-opacity-0");
    expect(host.style.getPropertyValue("--active-toggle")).toBe("0");
    expect(host.style.getPropertyValue("--toggle-count")).toBe("2");
  });

  it("selects the matching toggle and emits on click", () => {
    const onSelectedChange = jest.fn();
    renderWithServices(
      <ToggleGroup selected="b" onSelectedChange={onSelectedChange}>
        <Toggle value="a">A</Toggle>
        <Toggle value="b">B</Toggle>
        <Toggle value="c">C</Toggle>
      </ToggleGroup>,
    );
    const radios = screen.getAllByRole("radio");
    expect(radios[1]).toBeChecked();
    expect(document.querySelectorAll("bit-toggle")[1]).toHaveClass("bit-toggle--selected");
    fireEvent.click(radios[2]);
    expect(onSelectedChange).toHaveBeenCalledWith("c");
  });

  it("aria-label only when a label is given", () => {
    const { rerender } = renderWithServices(
      <ToggleGroup>
        <Toggle value="a">A</Toggle>
      </ToggleGroup>,
    );
    expect(screen.getByRole("radiogroup")).not.toHaveAttribute("aria-label");
    rerender(
      <ToggleGroup label="View">
        <Toggle value="a">A</Toggle>
      </ToggleGroup>,
    );
    expect(screen.getByRole("radiogroup")).toHaveAttribute("aria-label", "View");
  });

  it("berry: hidden without one, and its variant follows selection", () => {
    renderWithServices(
      <ToggleGroup selected="a">
        <Toggle value="a" berry={<Berry value={3} />}>
          A
        </Toggle>
        <Toggle value="b" berry={<Berry value={5} />}>
          B
        </Toggle>
        <Toggle value="c">C</Toggle>
      </ToggleGroup>,
    );
    const containers = document.querySelectorAll("bit-toggle label > span:last-child");
    expect(containers[2]).not.toBeVisible();
    expect(containers[0].querySelector("bit-berry")).toHaveTextContent("3");
    expect(containers[0].querySelector("bit-berry")).toHaveClass("tw-bg-bg-primary");
    expect(containers[1].querySelector("bit-berry")).toHaveClass("tw-bg-bg-brand");
  });
});

describe("ColorPassword (ported from color-password.component.spec.ts)", () => {
  const services = new Map<unknown, unknown>([
    [PlatformUtilsService, { copyToClipboard: jest.fn() }],
  ]);

  it("hides visible characters and exposes each one in an sr-only <code>", () => {
    renderWithServices(<ColorPassword password={"a1 &😀"} />, { i18n, services });
    document
      .querySelectorAll("[data-password-character]")
      .forEach((s) => expect(s).toHaveAttribute("aria-hidden", "true"));
    const codes = Array.from(document.querySelectorAll("[data-password-accessible] code")).map(
      (c) => c.textContent,
    );
    expect(codes).toEqual(["a", "1", "space", "&", "😀"]);
  });

  it("colors by character type", () => {
    renderWithServices(<ColorPassword password="a1&" />, { i18n, services });
    const spans = document.querySelectorAll("[data-password-character]");
    expect(spans[0]).toHaveClass("tw-text-main");
    expect(spans[1]).toHaveClass("tw-text-primary-600");
    expect(spans[2]).toHaveClass("tw-text-danger");
  });

  it("renders no accessible code for an empty password", () => {
    renderWithServices(<ColorPassword password="" />, { i18n, services });
    expect(document.querySelectorAll("code")).toHaveLength(0);
  });

  it("showCount: no aria-hidden, no sr-only block, and position numbers", () => {
    renderWithServices(<ColorPassword password="ab" showCount />, { i18n, services });
    expect(document.querySelector("[data-password-character]")).not.toHaveAttribute("aria-hidden");
    expect(document.querySelector("[data-password-accessible]")).toBeNull();
    expect(document.querySelectorAll("[data-password-character]")[1]).toHaveTextContent("b2");
  });
});

const required: ControlState = {
  status: "INVALID",
  touched: false,
  dirty: false,
  errors: { required: true },
  required: true,
  requiredTrue: false,
};

describe("FileUpload (ported from file-upload.component.spec.ts)", () => {
  it("placeholder, then the chosen file's name", () => {
    const file = new File(["x"], "license.json");
    const { rerender } = renderWithServices(<FileUpload label={<Label>License</Label>} />, {
      i18n,
    });
    expect(screen.getByText("No file chosen")).toBeInTheDocument();
    rerender(<FileUpload label={<Label>License</Label>} value={file} />);
    expect(document.querySelector("bit-file-name")).toHaveTextContent("license.json");
  });

  it("reports the selected file", () => {
    const onChange = jest.fn();
    renderWithServices(<FileUpload label={<Label>License</Label>} onChange={onChange} />, {
      i18n,
    });
    const file = new File(["x"], "a.json");
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [file] } });
    expect(onChange).toHaveBeenCalledWith(file);
  });

  it("labels and describes the choose-file button", () => {
    renderWithServices(
      <FileUpload label={<Label>License</Label>} hint={<Hint>JSON only</Hint>} id="up" />,
      { i18n },
    );
    const button = screen.getByLabelText("License");
    expect(button.tagName).toBe("BUTTON");
    expect(button.id).toBe("up-button");
    expect(document.querySelector("bit-file-upload")).toHaveAttribute("id", "up");
    const hint = document.querySelector("bit-hint")!;
    expect(button.getAttribute("aria-describedby")).toBe(`${hint.id} up-button-status`);
  });

  it("required marker, error once touched, disabled input", () => {
    const { rerender } = renderWithServices(
      <FileUpload label={<Label>License</Label>} control={required} />,
      { i18n },
    );
    expect(screen.getByText("*")).toBeInTheDocument();
    rerender(
      <FileUpload label={<Label>License</Label>} control={{ ...required, touched: true }} />,
    );
    expect(document.querySelector("bit-error")).toHaveTextContent("Input is required.");
    rerender(
      <FileUpload
        label={<Label>License</Label>}
        control={{ ...required, status: "DISABLED", errors: null }}
      />,
    );
    expect(document.querySelector("input[type=file]")).toBeDisabled();
  });
});

describe("FileDropzone (ported from file-dropzone.component.spec.ts)", () => {
  const a = new File(["aa"], "a.txt");
  const b = new File(["bbb"], "b.txt");

  it("shows the drop prompt and the max size hint", () => {
    renderWithServices(<FileDropzone label={<Label>Files</Label>} maxFileSize={5} />, { i18n });
    expect(screen.getByText("Click to upload or drag and drop")).toBeInTheDocument();
    expect(screen.getByText("Max file size: 5 MB")).toBeInTheDocument();
  });

  it("keeps only the first file in single mode, accumulates in multiple mode", () => {
    const onChange = jest.fn();
    const { unmount } = renderWithServices(
      <FileDropzone label={<Label>Files</Label>} onChange={onChange} />,
      { i18n },
    );
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [a, b] } });
    expect(onChange).toHaveBeenLastCalledWith([a]);
    unmount();

    renderWithServices(<FileDropzone label={<Label>Files</Label>} multiple onChange={onChange} />, {
      i18n,
    });
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [a] } });
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [b] } });
    expect(onChange).toHaveBeenLastCalledWith([a, b]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("removes a file with its delete button", () => {
    const onChange = jest.fn();
    renderWithServices(
      <FileDropzone label={<Label>Files</Label>} multiple value={[a, b]} onChange={onChange} />,
      { i18n },
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete a.txt" }));
    expect(onChange).toHaveBeenCalledWith([b]);
  });

  it("labels the native input once and describes it without repeats", () => {
    renderWithServices(
      <FileDropzone
        label={<Label>Files</Label>}
        hint={<Hint>Max 5</Hint>}
        maxFileSize={5}
        id="dz"
      />,
      { i18n },
    );
    const input = screen.getByLabelText("Files");
    expect(input.id).toBe("dz-input");
    expect(input).not.toHaveAttribute("aria-label");
    expect(document.querySelectorAll("label[for='dz-input']")).toHaveLength(1);
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    const hint = document.querySelector("bit-hint")!;
    expect(ids).toEqual(["dz-input-instructions", hint.id, "dz-input-size"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opens the picker on click unless disabled", () => {
    const click = jest.spyOn(HTMLInputElement.prototype, "click");
    const { rerender } = renderWithServices(<FileDropzone label={<Label>Files</Label>} />, {
      i18n,
    });
    fireEvent.click(screen.getByText("Click to upload or drag and drop"));
    expect(click).toHaveBeenCalledTimes(1);
    rerender(<FileDropzone label={<Label>Files</Label>} disabled />);
    fireEvent.click(screen.getByText("Click to upload or drag and drop"));
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector("input[type=file]")).toBeDisabled();
    click.mockRestore();
  });

  it("cancels dragover while disabled", () => {
    renderWithServices(<FileDropzone label={<Label>Files</Label>} disabled />, { i18n });
    const area = screen
      .getByText("Click to upload or drag and drop")
      .closest("div")!.parentElement!;
    const event = new Event("dragover", { bubbles: true, cancelable: true });
    act(() => {
      area.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("shows an error once a required control is touched", () => {
    renderWithServices(
      <FileDropzone label={<Label>Files</Label>} control={{ ...required, touched: true }} />,
      { i18n },
    );
    expect(document.querySelector("bit-error")).toHaveTextContent("Input is required.");
  });
});
