/**
 * Records the rendered DOM of CL pieces that aren't ported yet from the Angular Storybook, for the
 * React stories' stand-ins (`.storybook/angular-dom.tsx`).
 *
 *   node libs/react-components/scripts/capture-angular-dom.mjs [angularStorybookDir]
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { chromium } from "@playwright/test";

import { openStory, serve } from "./storybook-server.mjs";

const root = resolve(import.meta.dirname, "../../..");
const dir = resolve(process.argv[2] ?? resolve(root, "dist/storybook-angular"));
const out = resolve(import.meta.dirname, "../.storybook/angular-dom.json");

const P = "component-library-progress-progress-bar";
const L = "component-library-progress-progress-bar-lockup";
const S = "component-library-status-lockup";
const SEC = "component-library-section";
const I = "component-library-item";

const ICON = "button[biticonbutton]";
const CHIP = "button[bit-chip-action]";

const targets = {
  [`${P}--all-variants`]: ["bit-label"],
  [`${P}--with-label-and-helper-hint`]: ["bit-label"],
  [`${P}--start-hint`]: ["bit-label"],
  [`${L}--base`]: ["bit-label"],
  [`${L}--without-illustration`]: ["bit-label"],
  ...Object.fromEntries(
    ["default", "small", "responsive", "with-icon-tile", "no-graphic", "long-unbroken-title"].map(
      (s) => [`${S}--${s}`, ["button[bitbutton]"]],
    ),
  ),
  ...Object.fromEntries(
    [
      "header-variants",
      "header-end-slot-variants",
      "header-with-padding",
      "header-without-padding",
    ].map((s) => [`${SEC}--${s}`, [ICON]]),
  ),
  [`${I}--default`]: [CHIP, ICON],
  [`${I}--multiple-action-list`]: [CHIP, ICON],
  [`${I}--compact-mode`]: [CHIP, ICON],
  [`${I}--text-overflow-truncate`]: [ICON],
  [`${I}--text-overflow-wrap`]: [ICON],
  [`${I}--end-slot-spacing`]: [CHIP, ICON, "a[bitlink]", "button[bitbutton]"],
  "component-library-typography--default": ["bit-table"],
};

const server = await serve(dir);
const browser = await chromium.launch();
const page = await browser.newPage();
const result = {};

for (const [id, selectors] of Object.entries(targets)) {
  await openStory(page, server.url, id);
  result[id] = await page.evaluate((selectors) => {
    const clean = (el) => {
      const copy = el.cloneNode(true);
      const walk = (node) => {
        for (const child of Array.from(node.childNodes)) {
          if (child.nodeType === Node.COMMENT_NODE) {
            child.remove();
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            walk(child);
          }
        }
        if (node.nodeType === Node.ELEMENT_NODE) {
          for (const { name } of Array.from(node.attributes)) {
            if (/^(_ngcontent|_nghost|ng-reflect|ng-version)/.test(name)) {
              node.removeAttribute(name);
            }
          }
        }
      };
      walk(copy);
      return copy.outerHTML;
    };
    const root = document.querySelector("#storybook-root");
    return Object.fromEntries(
      selectors.map((s) => [s, Array.from(root.querySelectorAll(s)).map(clean)]),
    );
  }, selectors);
  console.log(
    id,
    Object.entries(result[id])
      .map(([s, a]) => `${s}×${a.length}`)
      .join(" "),
  );
}

writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
await browser.close();
server.close();
