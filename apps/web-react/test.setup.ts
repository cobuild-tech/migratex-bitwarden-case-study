import "@bitwarden/ui-common/setup-jest";
import "@testing-library/jest-dom";

import { TextDecoder, TextEncoder } from "node:util";

Object.assign(globalThis, { TextDecoder, TextEncoder });

// The Angular libraries the React shell still imports read these in jsdom (same as apps/web).
Object.defineProperty(window, "CSS", { value: null });
Object.defineProperty(window, "getComputedStyle", {
  value: () => ({ display: "none", appearance: ["-webkit-appearance"] }),
});
Object.defineProperty(document, "doctype", { value: "<!DOCTYPE html>" });
