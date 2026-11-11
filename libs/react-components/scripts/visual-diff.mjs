/**
 * Angular-vs-React screenshot diff for the CL port. Pairs stories by id across the two static
 * Storybook builds, screenshots `#storybook-root` in both (light and dark), and pixel-diffs them.
 * Also drives the interaction checks that a static snapshot can't cover.
 *
 *   node libs/react-components/scripts/visual-diff.mjs [--angular dir] [--react dir] [--only substr]
 *
 * Writes `dist/visual-diff/report.json` and, for every mismatch, `<id>.{angular,react,diff}.png`.
 * Exits 1 when anything differs or a story is missing on one side.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

import { openStory, serve } from "./storybook-server.mjs";

const root = resolve(import.meta.dirname, "../../..");
const { values: args } = parseArgs({
  options: {
    angular: { type: "string", default: resolve(root, "dist/storybook-angular") },
    react: { type: "string", default: resolve(root, "dist/storybook-react") },
    only: { type: "string" },
    out: { type: "string", default: resolve(root, "dist/visual-diff") },
  },
});
const outDir = resolve(args.out);

/** Angular stories with no React counterpart on purpose, and why. */
const NOT_PORTED = {
  "component-library-item--virtual-scrolling": "CDK virtual scroll is replaced in u11",
  "component-library-form-checkbox--in-table-row": "uses bit-table (u11)",
  "component-library-form-search--with-dialog-open": "opens a CL dialog (u09)",
};

/** Story id prefixes whose stories have no React counterpart yet, and why. */
const NOT_PORTED_PREFIXES = {};

const notPortedReason = (id) =>
  NOT_PORTED[id] ??
  Object.entries(NOT_PORTED_PREFIXES).find(([prefix]) => id.startsWith(prefix))?.[1];

/** Story id prefixes of the ported CL pieces; each unit adds its own. */
const PORTED_TITLES = [
  // u04
  "component-library-typography",
  "component-library-icon--",
  "component-library-svg",
  "component-library-badge--",
  "component-library-badge-list-",
  "component-library-berry",
  "component-library-avatar",
  "component-library-spinner--",
  "component-library-skeleton",
  "component-library-kbd",
  "component-library-progress",
  "component-library-status-lockup",
  "component-library-icon-tile",
  "component-library-cards-card",
  "component-library-section",
  "component-library-container",
  "component-library-item",
  // u05
  "component-library-button--",
  "component-library-icon-button--",
  "component-library-link--",
  "component-library-chips-chip--",
  "component-library-chips-chip-action--",
  "component-library-callout--",
  "component-library-banner--",
  "component-library-async-actions-",
  "component-library-chips-chip-filter",
  "component-library-chips-chip-group",
  "component-library-copy-click-directive",
  // u06
  "component-library-form-field--",
  "component-library-form-checkbox--",
  "component-library-form-radio-button--",
  "component-library-form-switch--",
  "component-library-form-search--",
  "component-library-form-password-toggle--",
  "component-library-form-error-summary--",
  "component-library-form-custom-validators--",
  "component-library-form-autofocus-directive--",
  "component-library-form-file-upload--",
  "component-library-form-file-dropzone--",
  "component-library-form--",
  "component-library-toggle-group--",
  "component-library-color-password--",
  // u07
  "component-library-form-select--",
  "component-library-form-multi-select--",
  // u08
  "component-library-tooltip--",
  "component-library-popover--",
  "component-library-menu--",
  "component-library-toast--",
  "component-library-badge-group--",
  // u14: all 29 importer story pairs (Shell Progress, Source Select, Controls, Keeper/LastPass login)
  "tools-import-",
];

/** Unit 11 uses an explicit matrix while the rest of the Angular table story catalog is ported. */
const PORTED_STORIES = new Set(
  ["default", "list", "compact", "loading", "empty", "grouped-virtualized", "many-columns"].map(
    (story) => `component-library-table-v2-beta--${story}`,
  ),
);

/** Freeze everything that moves, so two renders of the same DOM are pixel-identical. */
const FREEZE = `*, *::before, *::after {
  animation: none !important; transition: none !important; caret-color: transparent !important;
}`;

function storyIds(dir) {
  const index = JSON.parse(readFileSync(resolve(dir, "index.json"), "utf8"));
  return Object.values(index.entries)
    .filter((e) => e.type === "story")
    .map((e) => e.id);
}

function compare(a, b) {
  const A = PNG.sync.read(a);
  const B = PNG.sync.read(b);
  const width = Math.max(A.width, B.width);
  const height = Math.max(A.height, B.height);
  const pad = (img) => {
    if (img.width === width && img.height === height) {
      return img;
    }
    const out = new PNG({ width, height, fill: true });
    out.data.fill(255);
    PNG.bitblt(img, out, 0, 0, img.width, img.height, 0, 0);
    return out;
  };
  const diff = new PNG({ width, height });
  const pixels = pixelmatch(pad(A).data, pad(B).data, diff.data, width, height, {
    // Near-exact: hover and focus tints sit close to white, so the default 0.1 would hide them.
    // 0.01 only absorbs ±1 channel noise in anti-aliased edges, which varies run to run.
    threshold: 0.01,
  });
  return {
    pixels,
    size:
      A.width === B.width && A.height === B.height
        ? null
        : `${A.width}x${A.height} vs ${B.width}x${B.height}`,
    diff: PNG.sync.write(diff),
  };
}

const ng = await serve(resolve(args.angular));
const rx = await serve(resolve(args.react));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
  locale: "en-US",
});
const pages = { angular: await context.newPage(), react: await context.newPage() };
const bases = { angular: ng.url, react: rx.url };

const errors = { angular: [], react: [] };
for (const side of ["angular", "react"]) {
  pages[side].on("pageerror", (e) => errors[side].push(String(e)));
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

/**
 * Renders a story on both sides, runs `prepare(page)` (theme, viewport, hover, focus...), and
 * diffs `#storybook-root`.
 */
async function check(name, id, prepare = async () => {}, { expectChange = false } = {}) {
  const shots = {};
  let changed = null;
  for (const side of ["angular", "react"]) {
    const page = pages[side];
    errors[side].length = 0;
    await openStory(page, bases[side], id);
    await page.addStyleTag({ content: FREEZE });
    // The pointer stays where the previous check left it, which would pre-hover this story.
    await page.mouse.move(0, 0);
    const before = expectChange ? await page.locator("#storybook-root").screenshot() : null;
    await prepare(page);
    if (expectChange) {
      // Guards against a hover or focus that silently did nothing on either side.
      const after = await page.locator("#storybook-root").screenshot();
      const delta = compare(before, after);
      changed = (changed ?? true) && (delta.pixels > 0 || delta.size != null);
    }
    await page.waitForTimeout(50);
    shots[side] = await page.locator("#storybook-root").screenshot();
  }
  const result = compare(shots.angular, shots.react);
  const entry = {
    name,
    pixels: result.pixels,
    size: result.size,
    ...(expectChange ? { changed } : {}),
    errors: { angular: [...errors.angular], react: [...errors.react] },
  };
  if (result.pixels > 0 || result.size) {
    const file = name.replace(/[^a-z0-9-]+/gi, "_");
    writeFileSync(resolve(outDir, `${file}.angular.png`), shots.angular);
    writeFileSync(resolve(outDir, `${file}.react.png`), shots.react);
    writeFileSync(resolve(outDir, `${file}.diff.png`), result.diff);
  }
  console.log(
    `${entry.pixels === 0 && !entry.size ? (changed === false ? "INERT" : "same") : "DIFF"}  ${name}` +
      (entry.pixels ? `  ${entry.pixels}px` : "") +
      (entry.size ? `  size ${entry.size}` : ""),
  );
  return entry;
}

const dark = async (page) => {
  const apply = () =>
    page.evaluate(() => {
      document.documentElement.classList.remove("theme_light");
      document.documentElement.classList.add("theme_dark");
    });
  await apply();
  // Storybook's own theme setup can land after the story renders on a busy run and put
  // `theme_light` back, so settle and assert dark again.
  await page.waitForTimeout(200);
  await apply();
};

const angularIds = storyIds(args.angular).filter(
  (id) => PORTED_TITLES.some((t) => id.startsWith(t)) || PORTED_STORIES.has(id),
);
const reactIds = new Set(storyIds(args.react));
const report = { stories: [], interactions: [], missing: [], notPorted: [] };

for (const id of angularIds) {
  if (args.only && !id.includes(args.only)) {
    continue;
  }
  if (notPortedReason(id)) {
    report.notPorted.push({ id, reason: notPortedReason(id) });
    continue;
  }
  if (!reactIds.has(id)) {
    report.missing.push(id);
    console.log(`MISSING  ${id}`);
    continue;
  }
  report.stories.push(await check(`${id} [light]`, id));
  report.stories.push(await check(`${id} [dark]`, id, dark));
}

/* ---- Interaction checks from the unit's manual-QA list ---- */
const interactions = [];

// StatusLockup switches from base to small while its container is narrower than 768px. The
// preview wrapper adds 40px of padding, so viewports 806-809 straddle the breakpoint.
for (const width of [760, 806, 807, 808, 809, 840]) {
  for (const story of ["default", "responsive"]) {
    interactions.push([
      `status-lockup--${story} @${width}px`,
      `component-library-status-lockup--${story}`,
      async (page) => {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(100);
      },
    ]);
  }
}

// Avatar hover and keyboard focus, enabled and disabled (real pointer and keyboard, not test classes).
for (const story of ["interactive", "inactive"]) {
  interactions.push([
    `avatar--${story} hover`,
    `component-library-avatar--${story}`,
    async (page) => page.locator("#storybook-root button").first().hover(),
    // A disabled avatar has no hover style, in either framework.
    { expectChange: story === "interactive" },
  ]);
  interactions.push([
    `avatar--${story} keyboard focus`,
    `component-library-avatar--${story}`,
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
    },
    { expectChange: true },
  ]);
}

// Item focus ring: keyboard focus shows it, mouse focus doesn't; also in compact mode.
for (const story of ["default", "compact-mode", "content-types"]) {
  interactions.push([
    `item--${story} keyboard focus`,
    `component-library-item--${story}`,
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
    },
    { expectChange: true },
  ]);
  interactions.push([
    `item--${story} mouse focus`,
    `component-library-item--${story}`,
    async (page) => {
      await page.locator("#storybook-root [bit-item-content]").first().click();
    },
    { expectChange: true },
  ]);
  interactions.push([
    `item--${story} hover`,
    `component-library-item--${story}`,
    async (page) => page.locator("#storybook-root [bit-item-content]").first().hover(),
    { expectChange: true },
  ]);
}

// u05: real pointer hover and keyboard focus on the action components.
for (const [name, id, selector] of [
  ["button", "component-library-button--default", "button"],
  ["icon-button", "component-library-icon-button--default", "button"],
  ["link", "component-library-link--default", "a"],
  ["link button", "component-library-link--buttons", "button"],
  ["chip-action", "component-library-chips-chip-action--default", "button"],
  ["chip dismiss", "component-library-chips-chip--default", "button"],
]) {
  interactions.push([
    `${name} hover`,
    id,
    async (page) => page.locator(`#storybook-root ${selector}`).first().hover(),
    { expectChange: true },
  ]);
  interactions.push([
    `${name} keyboard focus`,
    id,
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
    },
    { expectChange: true },
  ]);
}

// u05: bitAction shows the button's spinner after the 75 ms delay while the action runs.
for (const index of [0, 1]) {
  interactions.push([
    `async-actions standalone click ${index === 0 ? "button" : "icon button"} (loading)`,
    "component-library-async-actions-standalone--using-promise",
    async (page) => {
      await page.locator("#storybook-root button").nth(index).click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
    },
    { expectChange: true },
  ]);
}

// u06: hover and keyboard focus on the form controls.
for (const [name, id, selector] of [
  ["form-field input", "component-library-form-field--default", "input"],
  ["form-field textarea", "component-library-form-field--textarea", "textarea"],
  ["checkbox", "component-library-form-checkbox--default", "input"],
  ["checkbox card", "component-library-form-checkbox--form-control-card", "input"],
  ["radio", "component-library-form-radio-button--inline", "input"],
  ["switch", "component-library-form-switch--default", "input"],
  ["toggle-group", "component-library-toggle-group--default", "label"],
  ["search", "component-library-form-search--default", "input"],
  ["file-dropzone", "component-library-form-file-dropzone--default", "bit-file-dropzone"],
]) {
  interactions.push([
    `${name} hover`,
    id,
    async (page) => page.locator(`#storybook-root ${selector}`).first().hover(),
    { expectChange: !["form-field input", "form-field textarea", "search"].includes(name) },
  ]);
  interactions.push([
    `${name} keyboard focus`,
    id,
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
    },
    { expectChange: true },
  ]);
}

// u06: a touched, invalid field shows its error after blur; typing a value clears it.
interactions.push([
  "form-field required blur (error)",
  "component-library-form-field--required",
  async (page) => {
    await page.locator("#storybook-root input").first().focus();
    await page.locator("#storybook-root input").first().blur();
  },
  { expectChange: true },
]);
interactions.push([
  "form-field required type + blur (valid)",
  "component-library-form-field--required",
  async (page) => {
    await page.locator("#storybook-root input").first().fill("value");
    await page.locator("#storybook-root input").first().blur();
  },
  { expectChange: true },
]);
interactions.push([
  "form validations submit",
  "component-library-form--validations",
  async (page) => page.locator("#storybook-root button[type=submit]").first().click(),
  { expectChange: false },
]);
interactions.push([
  "password-toggle click",
  "component-library-form-password-toggle--default",
  async (page) => page.locator("#storybook-root button").first().click(),
  { expectChange: true },
]);
interactions.push([
  "checkbox click",
  "component-library-form-checkbox--default",
  async (page) => page.locator("#storybook-root input").first().click(),
  { expectChange: true },
]);
interactions.push([
  "toggle-group select second",
  "component-library-toggle-group--default",
  async (page) => page.locator("#storybook-root label").nth(1).click(),
  { expectChange: true },
]);

// u08: tooltips show on hover after the 800 ms delay, and on keyboard focus.
for (const index of [0, 1, 2, 3]) {
  interactions.push([
    `tooltip all-positions hover ${index}`,
    "component-library-tooltip--all-positions",
    async (page) => {
      await page.locator("#storybook-root button").nth(index).hover();
      await page.waitForTimeout(1000);
    },
    { expectChange: true },
  ]);
}
for (const [name, id] of [
  ["tooltip all-positions", "component-library-tooltip--all-positions"],
  ["tooltip on-non-icon-button", "component-library-tooltip--on-non-icon-button"],
  ["icon-button", "component-library-icon-button--default"],
]) {
  interactions.push([
    `${name} keyboard focus (tooltip)`,
    id,
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
      await page.waitForTimeout(1000);
    },
    { expectChange: true },
  ]);
}
for (const [name, id, selector] of [
  ["tooltip on-disabled-button", "component-library-tooltip--on-disabled-button", "button"],
  ["badge custom-tooltip", "component-library-badge--custom-tooltip", "bit-badge"],
  ["badge truncated", "component-library-badge--truncated", "bit-badge"],
]) {
  interactions.push([
    `${name} hover (tooltip)`,
    id,
    async (page) => {
      await page.locator(`#storybook-root ${selector}`).first().hover();
      await page.waitForTimeout(1000);
    },
    { expectChange: true },
  ]);
}

// u08: menus open on click, move focus with the arrow keys, and close on Escape.
interactions.push([
  "menu closed-menu click (open)",
  "component-library-menu--closed-menu",
  async (page) => {
    await page.locator("#storybook-root button").first().click();
    await page.waitForTimeout(200);
  },
  { expectChange: true },
]);
for (const keys of [["ArrowDown"], ["ArrowDown", "ArrowDown"], ["ArrowUp"], ["End"], ["Home"]]) {
  interactions.push([
    `menu closed-menu keyboard open + ${keys.join(" ")}`,
    "component-library-menu--closed-menu",
    async (page) => {
      await page.mouse.click(1, 1);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(200);
      for (const key of keys) {
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(100);
    },
    { expectChange: true },
  ]);
}
interactions.push([
  "menu open-menu Escape (close)",
  "component-library-menu--open-menu",
  async (page) => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  },
]);
interactions.push([
  "chip-filter default click (open) + ArrowDown",
  "component-library-chips-chip-filter-deprecated--default",
  async (page) => {
    await page.locator("#storybook-root button").first().click();
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(100);
  },
  { expectChange: true },
]);

// u11: table focus chrome and synchronized wide-table horizontal scrolling.
interactions.push([
  "table-v2 default keyboard focus",
  "component-library-table-v2-beta--default",
  async (page) => {
    await page.mouse.click(1, 1);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);
  },
  { expectChange: true },
]);
interactions.push([
  "table-v2 many-columns horizontal scroll",
  "component-library-table-v2-beta--many-columns",
  async (page) => {
    // Angular's scrollers are custom elements and only real scroll containers can move, so match
    // any element whose computed overflow-x scrolls. The header comes first in DOM order.
    const scrollers = () =>
      page.locator("#storybook-root").evaluate((root) =>
        Array.from(root.querySelectorAll("*"))
          .filter((element) => {
            const { overflowX } = getComputedStyle(element);
            return (
              (overflowX === "auto" || overflowX === "scroll") &&
              element.scrollWidth > element.clientWidth
            );
          })
          .map((element) => element.scrollLeft),
      );
    await page.locator("#storybook-root").evaluate((root) => {
      const [, body] = Array.from(root.querySelectorAll("*")).filter((element) => {
        const { overflowX } = getComputedStyle(element);
        return (
          (overflowX === "auto" || overflowX === "scroll") &&
          element.scrollWidth > element.clientWidth
        );
      });
      body?.scrollTo({ left: 300 });
    });
    await page.waitForTimeout(150);
    const offsets = await scrollers();
    if (offsets.length < 2 || offsets.some((offset) => offset !== offsets[1] || offset === 0)) {
      throw new Error(`table header and body did not synchronize scrollLeft: ${offsets}`);
    }
  },
  { expectChange: true },
]);

// u08: popovers close on Escape and on an outside click, and reopen from their trigger.
for (const [name, close] of [
  ["Escape", async (page) => page.keyboard.press("Escape")],
  ["outside click", async (page) => page.mouse.click(1200, 700)],
]) {
  interactions.push([
    `popover default ${name} (close)`,
    "component-library-popover--default",
    async (page) => {
      await close(page);
      await page.waitForTimeout(200);
    },
    { expectChange: true },
  ]);
}
interactions.push([
  "popover default close + reopen",
  "component-library-popover--default",
  async (page) => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await page.locator("#storybook-root button").first().click();
    await page.waitForTimeout(200);
  },
]);

// u08: chip-group and badge-group overflow popovers, and toasts from the service and copy-click.
for (const [name, id] of [
  ["chip-group narrow", "component-library-chips-chip-group--narrow"],
  ["badge-group narrow", "component-library-badge-group--narrow"],
]) {
  interactions.push([
    `${name} click "+N" (popover)`,
    id,
    async (page) => {
      await page.locator("#storybook-root [bitoverflowtrigger]").first().click();
      await page.waitForTimeout(200);
    },
    { expectChange: true },
  ]);
}
for (const [name, id] of [
  ["toast service", "component-library-toast--service"],
  ["copy-click with-default-toast", "component-library-copy-click-directive--with-default-toast"],
]) {
  interactions.push([
    `${name} click (toast)`,
    id,
    async (page) => {
      await page.locator("#storybook-root button").first().click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
    },
    { expectChange: true },
  ]);
}

for (const [name, id, prepare, opts] of interactions) {
  if (args.only && !id.includes(args.only)) {
    continue;
  }
  report.interactions.push(
    await check(
      name,
      id,
      async (page) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await prepare(page);
      },
      opts,
    ),
  );
}

writeFileSync(resolve(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
await browser.close();
ng.close();
rx.close();

const failed = [...report.stories, ...report.interactions].filter((e) => e.pixels > 0 || e.size);
const inert = report.interactions.filter((e) => e.changed === false);
const withErrors = [...report.stories, ...report.interactions].filter(
  (e) => e.errors.angular.length || e.errors.react.length,
);
console.log(
  `\n${report.stories.length} story snapshots, ${report.interactions.length} interaction checks: ` +
    `${failed.length} differ, ${report.missing.length} missing, ${report.notPorted.length} not ported, ` +
    `${withErrors.length} with page errors, ${inert.length} inert interactions`,
);
process.exit(failed.length || report.missing.length || inert.length ? 1 : 0);
