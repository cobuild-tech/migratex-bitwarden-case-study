import "@bitwarden/ui-common/setup-jest";
import "@testing-library/jest-dom";

import { TextDecoder, TextEncoder } from "node:util";

Object.assign(globalThis, { TextDecoder, TextEncoder });
// React Router's data router needs Fetch API constructors in jsdom.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Headers, Request, Response } = require("node-fetch") as typeof import("node-fetch");
Object.assign(globalThis, { Headers, Request, Response });

// The Angular libraries the React shell still imports read these in jsdom (same as apps/web).
Object.defineProperty(window, "CSS", { value: null });
Object.defineProperty(window, "getComputedStyle", {
  value: () => ({ display: "none", appearance: ["-webkit-appearance"] }),
});
Object.defineProperty(document, "doctype", { value: "<!DOCTYPE html>" });
