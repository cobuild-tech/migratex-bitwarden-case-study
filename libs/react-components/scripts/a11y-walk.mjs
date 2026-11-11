/**
 * Screen-reader walk for the Unit 11 responsive filter dialog. Drives the same keyboard steps on the
 * Angular and React Storybooks at a 600px viewport and records, after every step, what an assistive
 * technology would announce: the focused element's accessibility-tree node (role, name, states) and
 * the dialog's accessibility snapshot. Prints both transcripts and every line where they differ.
 *
 *   node libs/react-components/scripts/a11y-walk.mjs [--angular dir] [--react dir] [--out dir]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

import { openStory, serve } from "./storybook-server.mjs";

const root = resolve(import.meta.dirname, "../../..");
const { values: args } = parseArgs({
  options: {
    angular: { type: "string", default: resolve(root, "dist/storybook-angular") },
    react: { type: "string", default: resolve(root, "dist/storybook-react") },
    out: { type: "string", default: resolve(root, "dist/a11y-walk") },
  },
});
const STORY = "component-library-table-v2-beta--list";

/** The focused node as a screen reader gets it from the browser's accessibility tree. */
async function focused(page, cdp) {
  const { result } = await cdp.send("Runtime.evaluate", {
    expression: "document.activeElement === document.body ? null : document.activeElement",
  });
  if (!result.objectId) {
    return "(nothing focused)";
  }
  const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
    objectId: result.objectId,
    fetchRelatives: false,
  });
  const node = nodes.find((n) => !n.ignored) ?? nodes[0];
  const states = (node.properties ?? [])
    .filter((p) => !["focusable", "focused", "readonly", "settable", "editable"].includes(p.name))
    .filter((p) => p.value.value !== false && p.value.value !== "false")
    .map((p) => `${p.name}=${p.value.value}`)
    .sort();
  return `${node.role?.value} "${node.name?.value ?? ""}" ${states.join(" ")}`.trim();
}

async function walk(page, cdp, log = []) {
  const note = async (step) => log.push(`${step}\n  focus: ${await focused(page, cdp)}`);
  const dialogSnap = async (step) =>
    log.push(`${step}\n${(await page.getByRole("dialog").ariaSnapshot()).replace(/^/gm, "  ")}`);
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  const live = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[aria-live], [role=status], [role=alert]")]
        .map((e) => e.textContent.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join(" | "),
    );

  // 1. Modal: announcement, initial focus, trap, focus return after Escape / Close / Done.
  await filters.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(300);
  await note("1a open Filters");
  await dialogSnap("1a dialog tree");
  const seen = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    seen.push(await focused(page, cdp));
  }
  const inDialog = await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
  log.push(`1b Tab x25 stays in dialog: ${inDialog}\n  cycle: ${[...new Set(seen)].join(" → ")}`);
  for (const how of ["Escape", "Close", "Done"]) {
    if (
      !(await page
        .getByRole("dialog")
        .isVisible()
        .catch(() => false))
    ) {
      await filters.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(300);
    }
    if (how === "Escape") {
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("dialog").getByRole("button", { name: how, exact: true }).click();
    }
    await page.waitForTimeout(400);
    await note(`1c after ${how}`);
  }

  // 2. Collections tree: labels, sections, arrow-key movement.
  await filters.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(300);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Collections/ })
    .click();
  await page.waitForTimeout(400);
  await note("2a open Collections");
  await dialogSnap("2a collections tree");
  // Angular drops focus to the body on drill-in; start both sides on the first tree item.
  await page.getByRole("dialog").getByRole("treeitem").first().focus();
  await note("2b focus first item");
  for (const key of [
    "ArrowDown",
    "ArrowDown",
    "ArrowRight",
    "ArrowRight",
    "ArrowDown",
    "ArrowLeft",
    "ArrowLeft",
    "ArrowUp",
  ]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
    await note(`2b ${key}`);
  }

  // 3. One descendant selected → parent mixed.
  const tree = page.getByRole("dialog").getByRole("tree");
  await tree
    .getByRole("treeitem")
    .first()
    .focus()
    .catch(() => {});
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await note("3a Space on first child");
  await page.keyboard.press("ArrowLeft");
  await note("3b Left to parent");
  await dialogSnap("3c tree after one child selected");

  // 4. Search: single match, no match, clear.
  const search = page.getByRole("dialog").locator("input[type=search], input[type=text]").first();
  for (const [step, text] of [
    ["4a one match", "Engineering"],
    ["4b no match", "zzzz"],
    ["4c cleared", ""],
  ]) {
    await search.fill(text);
    await page.waitForTimeout(400);
    await note(step);
    log.push(`  live: ${await live()}`);
    await dialogSnap(`${step} tree`);
  }
  return log.join("\n");
}

const outDir = resolve(args.out);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const results = {};
for (const side of ["angular", "react"]) {
  const server = await serve(resolve(args[side]));
  const context = await browser.newContext({
    viewport: { width: 600, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const cdp = await context.newCDPSession(page);
  await openStory(page, server.url, STORY);
  const partial = [];
  try {
    results[side] = await walk(page, cdp, partial);
  } catch (e) {
    results[side] = `${partial.join("\n")}\nWALK FAILED: ${e.message.split("\n")[0]}`;
  }
  if (errors.length) {
    results[side] += `\npage errors: ${errors.join(" | ")}`;
  }
  writeFileSync(resolve(outDir, `${side}.txt`), results[side]);
  await context.close();
  server.close();
}
await browser.close();

const a = results.angular.split("\n");
const r = results.react.split("\n");
const diffs = [];
for (let i = 0; i < Math.max(a.length, r.length); i++) {
  if (a[i] !== r[i]) {
    diffs.push(`line ${i + 1}\n  angular: ${a[i] ?? "(none)"}\n  react:   ${r[i] ?? "(none)"}`);
  }
}
console.log(`transcripts in ${outDir}\n${diffs.length} differing line(s)`);
console.log(diffs.slice(0, 60).join("\n"));
process.exit(diffs.length ? 1 : 0);
