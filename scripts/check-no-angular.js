#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

// u32 l (owner decision, 2026-11-26): @angular/core may ship as the DI + signals runtime only
// (no compiler, no templates). Every other @angular package is forbidden.
const ALLOWED_PATHS = [/(?:^|[\\/])node_modules[\\/]@angular[\\/]core[\\/]/i];
const FORBIDDEN_PATHS = [
  ["@angular", /(?:^|[\\/])@angular[\\/]/i],
  ["zone.js", /(?:^|[\\/])zone\.js(?:[\\/]|$)/i],
  ["@ngtools", /(?:^|[\\/])@ngtools(?:[\\/]|$)/i],
  ["Angular component/module", /\.(?:component|module|directive|pipe)\.tsx?(?:[?!|]|$)/i],
];
const NGTOOLS_PATH = /(?:^|[\\/])@ngtools(?:[\\/]|$)/i;

function flattenModules(modules, parent, result = []) {
  for (const module of modules ?? []) {
    if (!module || typeof module !== "object") {
      continue;
    }

    const record = { module, parent };
    result.push(record);
    flattenModules(module.modules, record, result);
  }

  return result;
}

function statsModules(stats) {
  return [
    ...(stats.modules ?? []),
    ...(stats.children ?? []).flatMap((child) => statsModules(child)),
  ];
}

function moduleCandidates(module) {
  return [module.nameForCondition, module.name, module.identifier?.split("!").at(-1)]
    .filter((value) => typeof value === "string")
    .map((value) => value.replaceAll("\\", "/"));
}

function displayName(module) {
  const candidate = moduleCandidates(module)[0] ?? String(module.id ?? "<unknown module>");
  const withoutLoaders = candidate.split("!").at(-1);
  const relative = path.relative(process.cwd(), withoutLoaders);

  return relative && !relative.startsWith("..") ? relative : withoutLoaders;
}

function forbiddenReason(module) {
  for (const candidate of moduleCandidates(module)) {
    if (ALLOWED_PATHS.some((pattern) => pattern.test(candidate))) {
      continue;
    }
    for (const [label, pattern] of FORBIDDEN_PATHS) {
      if (pattern.test(candidate)) {
        return label;
      }
    }
  }

  if (
    typeof module.identifier === "string" &&
    module.identifier
      .split("!")
      .slice(0, -1)
      .some((loader) => NGTOOLS_PATH.test(loader))
  ) {
    return "@ngtools loader";
  }

  return undefined;
}

function ngtoolsLoaderName(module) {
  if (typeof module.identifier !== "string") {
    return undefined;
  }

  const loader = module.identifier
    .split("!")
    .slice(0, -1)
    .find((candidate) => NGTOOLS_PATH.test(candidate));
  return loader ? displayName({ identifier: loader }) : undefined;
}

function moduleKeys(module) {
  return [module.identifier, module.name, module.id]
    .filter((value) => value !== undefined && value !== null)
    .map(String);
}

function createModuleIndex(records) {
  const index = new Map();
  for (const record of records) {
    for (const key of moduleKeys(record.module)) {
      if (!index.has(key)) {
        index.set(key, record);
      }
    }
  }
  return index;
}

function findIssuer(record, index) {
  const issuerPath = record.module.issuerPath;
  if (Array.isArray(issuerPath) && issuerPath.length > 0) {
    const issuer = issuerPath.at(-1);
    for (const key of moduleKeys(issuer)) {
      if (index.has(key) && index.get(key) !== record) {
        return index.get(key);
      }
    }
  }

  for (const reason of record.module.reasons ?? []) {
    for (const key of [reason.moduleIdentifier, reason.moduleName, reason.moduleId]) {
      if (key !== undefined && key !== null && index.has(String(key))) {
        const issuer = index.get(String(key));
        if (issuer !== record) {
          return issuer;
        }
      }
    }
  }

  return record.parent;
}

function importChain(record, index) {
  const chain = [];
  const seen = new Set();
  let current = record;

  while (current && !seen.has(current)) {
    seen.add(current);
    const name = displayName(current.module);
    if (chain.at(-1) !== name) {
      chain.push(name);
    }
    current = findIssuer(current, index);
  }

  return chain.reverse();
}

function inspectStats(stats) {
  const records = flattenModules(statsModules(stats));
  const index = createModuleIndex(records);
  const hits = new Map();

  for (const record of records) {
    const reason = forbiddenReason(record.module);
    if (!reason) {
      continue;
    }

    const module =
      reason === "@ngtools loader"
        ? (ngtoolsLoaderName(record.module) ?? "@ngtools/webpack loader")
        : displayName(record.module);
    // Nested/concatenated webpack stats repeat source modules. The loader is a build-wide
    // violation, so report it once while retaining the number of affected module records.
    const key = reason === "@ngtools loader" ? reason : `${reason}\0${module}`;
    const existing = hits.get(key);
    if (existing) {
      existing.occurrences += 1;
      continue;
    }

    hits.set(key, {
      module,
      reason,
      chain: importChain(record, index),
      occurrences: 1,
    });
  }

  return [...hits.values()];
}

function checkStatsFiles(files, output = console) {
  let found = 0;

  for (const file of files) {
    const absolutePath = path.resolve(file);
    if (!fs.existsSync(absolutePath)) {
      throw new Error(
        `Webpack stats file not found: ${file}. Build with the Nx --stats-json option first.`,
      );
    }

    const stats = JSON.parse(fs.readFileSync(absolutePath, "utf8"));
    const hits = inspectStats(stats);
    const buildName = path.basename(path.dirname(absolutePath));

    if (hits.length === 0) {
      output.log(`PASS ${buildName}: no Angular-reachable modules.`);
      continue;
    }

    found += hits.length;
    output.error(`FAIL ${buildName}: ${hits.length} Angular-reachable module(s).`);
    for (const hit of hits) {
      output.error(`\n- ${hit.module} [${hit.reason}]`);
      if (hit.occurrences > 1) {
        output.error(`  (${hit.occurrences} matching module records)`);
      }
      output.error("  import chain:");
      hit.chain.forEach((module, index) => {
        output.error(`    ${index === 0 ? "" : "-> "}${module}`);
      });
    }
  }

  return found === 0;
}

module.exports = {
  checkStatsFiles,
  displayName,
  flattenModules,
  forbiddenReason,
  importChain,
  inspectStats,
  statsModules,
};

if (require.main === module) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error("Usage: node scripts/check-no-angular.js <stats.json> [stats.json ...]");
    process.exitCode = 2;
  } else {
    try {
      process.exitCode = checkStatsFiles(files) ? 0 : 1;
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    }
  }
}
