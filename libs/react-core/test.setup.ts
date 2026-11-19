import "@testing-library/jest-dom";

import { TextDecoder, TextEncoder } from "node:util";

// React Router's DOM build uses the encoding globals that browsers provide. jsdom does not copy
// Node's implementations onto its window.
Object.assign(globalThis, { TextDecoder, TextEncoder });
// React Router's data router needs Fetch API constructors in jsdom.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Headers, Request, Response } = require("node-fetch") as typeof import("node-fetch");
Object.assign(globalThis, { Headers, Request, Response });
