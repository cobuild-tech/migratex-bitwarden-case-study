/**
 * Scroll QA for the Unit 11 tables: steps each virtual list from top to its exact end, and the wide
 * table to its far horizontal edge, on both Storybooks. At every step it checks that the viewport
 * is filled with rows (no blank frames or gaps), that no row is rendered twice, that consecutive
 * steps overlap (no jumps), and that the header stays pinned and aligned with the body.
 *
 *   node libs/react-components/scripts/scroll-check.mjs [--angular dir] [--react dir]
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

import { openStory, serve } from "./storybook-server.mjs";

const root = resolve(import.meta.dirname, "../../..");
const { values: args } = parseArgs({
  options: {
    angular: { type: "string", default: resolve(root, "dist/storybook-angular") },
    react: { type: "string", default: resolve(root, "dist/storybook-react") },
  },
});

/** `lastRow` is the text the final data row must contain once the list is at its end. */
const VERTICAL = [
  { id: "component-library-table--scrollable", firstRow: "name-0", lastRow: "name-99" },
  {
    id: "component-library-table-v2-beta--grouped-virtualized",
    firstRow: "Logins",
    lastRow: "Item",
  },
  { id: "component-library-table-v2-beta--many-columns", firstRow: null, lastRow: null },
];
const HORIZONTAL = ["component-library-table-v2-beta--many-columns"];

/** Runs in the page: the element that scrolls furthest on `axis`, falling back to the document. */
function findScroller(axis) {
  const key = axis === "y" ? ["scrollHeight", "clientHeight"] : ["scrollWidth", "clientWidth"];
  let best = document.scrollingElement;
  let bestOverflow = best[key[0]] - best[key[1]];
  for (const el of document.querySelectorAll("#storybook-root *, main, body")) {
    const style = getComputedStyle(el);
    const overflow = axis === "y" ? style.overflowY : style.overflowX;
    if (!/(auto|scroll)/.test(overflow)) {
      continue;
    }
    const amount = el[key[0]] - el[key[1]];
    if (amount > bestOverflow) {
      best = el;
      bestOverflow = amount;
    }
  }
  best.setAttribute("data-scroll-check", axis);
  return bestOverflow;
}

/** Runs in the page: what the viewport shows right now. */
function sample() {
  const el = document.querySelector("[data-scroll-check=y]");
  const isDoc = el === document.scrollingElement;
  const box = isDoc ? { top: 0, bottom: innerHeight } : el.getBoundingClientRect();
  const header = document.querySelector("#storybook-root thead, #storybook-root [role=rowgroup]");
  const headerBox = header?.getBoundingClientRect();
  const top = Math.max(box.top, headerBox && headerBox.bottom <= box.bottom ? headerBox.bottom : 0);
  const rows = [
    ...document.querySelectorAll("#storybook-root tbody tr, #storybook-root [role=row]"),
  ]
    .filter((r) => !r.closest("thead") && r.getAttribute("aria-hidden") !== "true")
    .map((r) => ({
      text: r.innerText.replace(/\s+/g, " ").trim(),
      rect: r.getBoundingClientRect(),
    }))
    .filter((r) => r.text && r.rect.bottom > top + 1 && r.rect.top < box.bottom - 1)
    .sort((a, b) => a.rect.top - b.rect.top);
  // Largest vertical stretch of the viewport not covered by any row.
  let gap = 0;
  let cursor = top;
  for (const r of rows) {
    gap = Math.max(gap, r.rect.top - cursor);
    cursor = Math.max(cursor, r.rect.bottom);
  }
  const contentEnd = Math.min(box.bottom, el.scrollHeight - el.scrollTop + box.top);
  gap = Math.max(gap, contentEnd - cursor);
  return {
    scrollTop: el.scrollTop,
    max: el.scrollHeight - el.clientHeight,
    texts: rows.map((r) => r.text),
    gap: Math.round(gap),
    headerTop: headerBox ? Math.round(headerBox.top - box.top) : null,
    headerSticky: header ? getComputedStyle(header).position === "sticky" : false,
  };
}

const problems = [];
const fail = (msg) => {
  problems.push(msg);
  console.log(`FAIL  ${msg}`);
};

async function vertical(page, side, { id, firstRow, lastRow }) {
  await page.evaluate(findScroller, "y");
  const steps = [];
  let s = await page.evaluate(sample);
  steps.push(s);
  const stride = await page.evaluate(() => {
    const el = document.querySelector("[data-scroll-check=y]");
    return Math.max(40, Math.floor(el.clientHeight / 2));
  });
  for (let guard = 0; s.scrollTop < s.max && guard < 400; guard++) {
    await page.evaluate((dy) => {
      document.querySelector("[data-scroll-check=y]").scrollTop += dy;
    }, stride);
    await page.waitForTimeout(60);
    s = await page.evaluate(sample);
    steps.push(s);
  }
  const name = `${side} ${id}`;
  const headerTops = new Set(steps.map((x) => x.headerTop));
  for (const [i, x] of steps.entries()) {
    const at = `${name} @${x.scrollTop}/${x.max}`;
    if (x.texts.length === 0) {
      fail(`${at}: blank frame`);
    }
    if (new Set(x.texts).size !== x.texts.length) {
      fail(`${at}: duplicate rows ${x.texts.filter((t, j) => x.texts.indexOf(t) !== j)}`);
    }
    // List presentation leaves an 8-9px item gutter on both sides; a missing row is 40px+.
    if (x.gap > 24) {
      fail(`${at}: ${x.gap}px unfilled gap`);
    }
    const prev = steps[i - 1];
    if (prev && !x.texts.some((t) => prev.texts.includes(t))) {
      fail(`${at}: jumped, no overlap with previous step`);
    }
  }
  if (headerTops.size > 1 && steps[0].headerSticky) {
    // Angular v1's header is not sticky and moves with the CDK viewport; sticky ones must stay put.
    const pinned = steps.slice(1).every((x) => x.headerTop === steps[1].headerTop);
    if (!pinned) {
      fail(`${name}: header drift ${[...headerTops].join(",")}`);
    }
  }
  const first = steps[0].texts[0] ?? "";
  const last = s.texts.at(-1) ?? "";
  if (firstRow && !first.includes(firstRow)) {
    fail(`${name}: first row "${first}" lacks "${firstRow}"`);
  }
  if (lastRow && !last.includes(lastRow)) {
    fail(`${name}: last row "${last}" lacks "${lastRow}"`);
  }
  const mid = steps[Math.floor(steps.length / 2)];
  console.log(
    `${name}: ${steps.length} steps, top "${first}", middle "${mid.texts[0]}", end "${last}"`,
  );
  return { first, last, steps: steps.length, gaps: steps.map((x) => x.gap) };
}

async function horizontal(page, side, id) {
  const overflow = await page.evaluate(findScroller, "x");
  const name = `${side} ${id} (horizontal)`;
  if (overflow <= 0) {
    fail(`${name}: nothing scrolls horizontally`);
    return;
  }
  const read = () =>
    page.evaluate(() => {
      const el = document.querySelector("[data-scroll-check=x]");
      const head = document.querySelector(
        "#storybook-root thead th, #storybook-root [role=columnheader]",
      );
      const cell = document.querySelector(
        "#storybook-root tbody td, #storybook-root [role=row]:not(:first-child) [role=cell], #storybook-root [role=gridcell]",
      );
      return {
        left: el.scrollLeft,
        max: el.scrollWidth - el.clientWidth,
        headerX: Math.round(head.getBoundingClientRect().left),
        cellX: Math.round(cell.getBoundingClientRect().left),
        lastHeader: (() => {
          const all = document.querySelectorAll(
            "#storybook-root thead th, #storybook-root [role=columnheader]",
          );
          const r = all[all.length - 1].getBoundingClientRect();
          return {
            right: Math.round(r.right),
            visible: r.right <= el.getBoundingClientRect().right + 1,
          };
        })(),
      };
    });
  for (const fraction of [0, 0.5, 1]) {
    await page.evaluate((f) => {
      const el = document.querySelector("[data-scroll-check=x]");
      el.scrollLeft = (el.scrollWidth - el.clientWidth) * f;
      el.dispatchEvent(new Event("scroll"));
    }, fraction);
    await page.waitForTimeout(120);
    const r = await read();
    if (Math.abs(r.headerX - r.cellX) > 1) {
      fail(`${name} @${r.left}/${r.max}: header ${r.headerX} vs body ${r.cellX}`);
    }
    if (fraction === 1 && !r.lastHeader.visible) {
      fail(`${name}: last column clipped at far edge`);
    }
  }
  console.log(`${name}: header/body aligned at 0, middle and far edge`);
}

const servers = {
  angular: await serve(resolve(args.angular)),
  react: await serve(resolve(args.react)),
};
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

const summary = {};
for (const story of VERTICAL) {
  for (const side of ["angular", "react"]) {
    await openStory(page, servers[side].url, story.id);
    summary[`${side} ${story.id}`] = await vertical(page, side, story);
  }
  const a = summary[`angular ${story.id}`];
  const r = summary[`react ${story.id}`];
  if (a.first !== r.first || a.last !== r.last) {
    fail(`${story.id}: Angular "${a.first}"…"${a.last}" vs React "${r.first}"…"${r.last}"`);
  }
  if (a.steps === r.steps && a.gaps.some((g, i) => Math.abs(g - r.gaps[i]) > 1)) {
    fail(`${story.id}: gaps differ, Angular ${a.gaps} vs React ${r.gaps}`);
  }
}
for (const id of HORIZONTAL) {
  for (const side of ["angular", "react"]) {
    await openStory(page, servers[side].url, id);
    await horizontal(page, side, id);
  }
}
for (const e of pageErrors) {
  fail(`page error: ${e}`);
}

await browser.close();
servers.angular.close();
servers.react.close();
console.log(`\n${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
