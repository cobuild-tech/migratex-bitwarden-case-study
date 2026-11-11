/**
 * Bulk-actions QA for Unit 11: runs the Angular and React `Bulk Actions Bar` stories in Chromium
 * twice, once as macOS (Cmd) and once as Windows (Ctrl), and diffs what each side does:
 *
 * - overflow: at several container widths, which actions stay in the bar, whether labels collapse
 *   (compact), whether the "Additional actions" trigger shows, what its menu lists, and that no
 *   visible button spills out of the bar;
 * - roving tabindex: one tab stop, ArrowLeft/Right wrapping, Home/End;
 * - Cmd/Ctrl+B: focus moves into the bar, a second press returns it, the other-platform modifier
 *   also works (as in Angular), Cmd+Ctrl+B does nothing, and the announcement names the right key;
 * - focus repair: with focus on the last action, narrowing the bar until that action overflows
 *   must leave focus on a visible toolbar button and keep exactly one tab stop.
 *
 *   node libs/react-components/scripts/bulk-check.mjs [--angular dir] [--react dir]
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

const STORY = "component-library-bulk-actions-bar--";
const PLATFORMS = {
  mac: {
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    platform: "MacIntel",
    mod: "Meta",
    other: "Control",
  },
  windows: {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    platform: "Win32",
    mod: "Control",
    other: "Meta",
  },
};
const WIDTHS = [180, 260, 340, 480, 900];

/**
 * Known, intentional differences. Below ~200px the bar's fixed shell (count + Clear) plus the
 * trigger is wider than the container, so the trigger spills on both sides alike. And when the
 * focused action is packed into the menu, Angular's repair effect runs after Chromium has already
 * dropped focus to <body>, so its `hadFocus` check fails and focus is lost; React keeps it on Clear,
 * which is what the Angular code intends.
 */
const SHELL_MIN_WIDTH = 200;
const KNOWN_DIFFS = new Set(["repair.after", "repair.afterVisible"]);

const problems = [];
const fail = (msg) => {
  problems.push(msg);
  console.log(`  ✗ ${msg}`);
};

/** Runs in the page: a snapshot of the bar. */
function snapshot() {
  const bar = document.querySelector("[role=toolbar]");
  const name = (el) => (el.getAttribute("aria-label") || el.innerText || "").trim();
  const shown = (el) => el.offsetParent !== null && getComputedStyle(el).visibility !== "hidden";
  const barBox = bar.getBoundingClientRect();
  const buttons = [...bar.querySelectorAll("button")];
  const visible = buttons.filter(shown);
  const active = document.activeElement;
  return {
    visible: visible.map(name),
    tabStops: visible.filter((b) => b.tabIndex === 0).map(name),
    labelsShown: visible.some((b) => {
      const span = [...b.querySelectorAll("span")].find((s) => s.textContent.trim());
      return span != null && shown(span) && !span.classList.contains("tw-sr-only");
    }),
    spill: visible
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.right > barBox.right + 1 || r.left < barBox.left - 1;
      })
      .map(name),
    active: active && bar.contains(active) ? name(active) : active?.id || active?.tagName,
    activeVisible: active && bar.contains(active) ? shown(active) : null,
    announcement: document.querySelector("[role=status][aria-live]")?.textContent.trim(),
  };
}

async function setWidth(page, width) {
  await page.evaluate((w) => {
    const box = document.querySelector("[role=toolbar]").closest("[style*='width']");
    box.style.width = `${w}px`;
  }, width);
  await page.waitForTimeout(300);
}

async function addOutsideButton(page) {
  await page.evaluate(() => {
    const b = document.createElement("button");
    b.id = "outside";
    b.textContent = "Outside";
    document.body.prepend(b);
  });
}

async function menuItems(page) {
  const trigger = page.locator("[role=toolbar] button[aria-label='Additional actions']");
  if (!(await trigger.isVisible())) return null;
  await trigger.click();
  await page.waitForTimeout(200);
  const items = await page
    .locator("[role=menu] [role=menuitem], [role=menu] button")
    .allInnerTexts();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  return items.map((t) => t.trim()).filter(Boolean);
}

async function run(page, base, platform) {
  const out = {};

  // Overflow across widths.
  await openStory(page, base, `${STORY}with-overflow`);
  for (const width of WIDTHS) {
    await setWidth(page, width);
    const s = await page.evaluate(snapshot);
    out[`overflow@${width}`] = {
      visible: s.visible,
      compact: !s.labelsShown,
      spill: s.spill,
      menu: await menuItems(page),
    };
  }

  // Roving tabindex and arrows, on the full-width Default story.
  await openStory(page, base, `${STORY}default`);
  await addOutsideButton(page);
  await page.focus("#outside");
  await page.keyboard.press(`${platform.mod}+b`);
  const roving = [(await page.evaluate(snapshot)).active];
  for (const key of [
    "ArrowRight",
    "ArrowRight",
    "ArrowRight",
    "ArrowRight",
    "End",
    "Home",
    "ArrowLeft",
  ]) {
    await page.keyboard.press(key);
    roving.push((await page.evaluate(snapshot)).active);
  }
  out.roving = { sequence: roving, tabStops: (await page.evaluate(snapshot)).tabStops };

  // Shortcut.
  await page.focus("#outside");
  const shortcut = { announcement: (await page.evaluate(snapshot)).announcement };
  await page.keyboard.press(`${platform.mod}+b`);
  shortcut.afterMod = (await page.evaluate(snapshot)).active;
  await page.keyboard.press(`${platform.mod}+b`);
  shortcut.afterSecondMod = (await page.evaluate(snapshot)).active;
  await page.keyboard.press(`${platform.other}+b`);
  shortcut.afterOther = (await page.evaluate(snapshot)).active;
  await page.keyboard.press(`${platform.other}+b`);
  await page.focus("#outside");
  await page.keyboard.press("Meta+Control+b");
  shortcut.afterBoth = (await page.evaluate(snapshot)).active;
  out.shortcut = shortcut;

  // Focus repair.
  await openStory(page, base, `${STORY}with-overflow`);
  await setWidth(page, 900);
  await addOutsideButton(page);
  await page.focus("#outside");
  await page.keyboard.press(`${platform.mod}+b`);
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  const before = (await page.evaluate(snapshot)).active;
  await setWidth(page, 260);
  const after = await page.evaluate(snapshot);
  out.repair = {
    before,
    after: after.active,
    afterVisible: after.activeVisible,
    tabStops: after.tabStops,
  };
  return out;
}

function check(platformName, side, r) {
  for (const [key, v] of Object.entries(r)) {
    if (key.startsWith("overflow@") && Number(key.slice(9)) >= SHELL_MIN_WIDTH && v.spill.length) {
      fail(`${platformName} ${side} ${key}: buttons spill out of the bar: ${v.spill}`);
    }
  }
  if (r.roving.tabStops.length !== 1) {
    fail(`${platformName} ${side}: ${r.roving.tabStops.length} tab stops (${r.roving.tabStops})`);
  }
  const s = r.shortcut;
  if (s.afterMod !== "Clear") fail(`${platformName} ${side}: Mod+B focused ${s.afterMod}`);
  if (s.afterSecondMod !== "outside") {
    fail(`${platformName} ${side}: second Mod+B left focus on ${s.afterSecondMod}`);
  }
  if (s.afterBoth !== "outside") {
    fail(`${platformName} ${side}: Cmd+Ctrl+B moved focus to ${s.afterBoth}`);
  }
  const expectKey = platformName === "mac" ? "Command+B" : "Ctrl+B";
  if (!s.announcement?.includes(expectKey)) {
    fail(`${platformName} ${side}: announcement lacks ${expectKey}: "${s.announcement}"`);
  }
  const repairBroken =
    r.repair.tabStops.length !== 1 || (side === "react" && !r.repair.afterVisible);
  if (repairBroken) {
    fail(
      `${platformName} ${side}: focus repair left focus on ${r.repair.after} (visible ${r.repair.afterVisible}), tab stops ${r.repair.tabStops}`,
    );
  }
}

function diff(prefix, a, r) {
  if (KNOWN_DIFFS.has(prefix.split(".").slice(1).join("."))) {
    return;
  }
  if (typeof a !== "object" || a === null || typeof r !== "object" || r === null) {
    if (JSON.stringify(a) !== JSON.stringify(r)) {
      fail(`${prefix}: Angular ${JSON.stringify(a)} vs React ${JSON.stringify(r)}`);
    }
    return;
  }
  if (Array.isArray(a)) {
    if (JSON.stringify(a) !== JSON.stringify(r)) {
      fail(`${prefix}: Angular ${JSON.stringify(a)} vs React ${JSON.stringify(r)}`);
    }
    return;
  }
  for (const key of new Set([...Object.keys(a), ...Object.keys(r)])) {
    diff(`${prefix}.${key}`, a[key], r[key]);
  }
}

const servers = {
  angular: await serve(resolve(args.angular)),
  react: await serve(resolve(args.react)),
};
const browser = await chromium.launch();
const pageErrors = [];
const results = {};
for (const [platformName, platform] of Object.entries(PLATFORMS)) {
  for (const side of ["angular", "react"]) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
      userAgent: platform.userAgent,
    });
    await context.addInitScript((p) => {
      Object.defineProperty(Navigator.prototype, "platform", { get: () => p });
    }, platform.platform);
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(`${platformName} ${side}: ${e}`));
    console.log(`${platformName} / ${side}`);
    const r = await run(page, servers[side].url, platform);
    results[`${platformName} ${side}`] = r;
    for (const [key, v] of Object.entries(r)) console.log(`  ${key}: ${JSON.stringify(v)}`);
    check(platformName, side, r);
    await context.close();
  }
  diff(platformName, results[`${platformName} angular`], results[`${platformName} react`]);
}
for (const e of pageErrors) fail(`page error: ${e}`);

await browser.close();
servers.angular.close();
servers.react.close();
console.log(`\n${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
