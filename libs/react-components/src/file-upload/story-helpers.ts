import { ControlState } from "../form-field/control-state";

/** A touched control whose only validator returns `{ custom: { message } }`. */
export function erroredControl(message: string): ControlState {
  return {
    status: "INVALID",
    touched: true,
    dirty: false,
    errors: { custom: { message } },
    required: false,
    requiredTrue: false,
  };
}

export function createMockFile(name: string, sizeBytes: number): File {
  const content = new Uint8Array(sizeBytes);
  return new File([content], name, { type: "application/octet-stream" });
}
