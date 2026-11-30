/* eslint-env node */
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

const angularPreset = require("../../libs/shared/jest.config.angular");

const workspaceRoot = path.resolve(__dirname, "../..");

/**
 * Splits a web / bit-web Jest config into two projects until the remaining Angular components are ported (u32 l):
 * - the plain React preset (`libs/shared/jest.config.react.js`) for every spec, except
 * - the specs listed in `angular-legacy-specs.json`, which still need Angular's test environment
 *   (TestBed, `fakeAsync`, zone.js) and run on `jest-preset-angular` with the zone test setup.
 *
 * u32 l ports each listed component with its spec, then removes this file and the list.
 *
 * @param {import('jest').Config} config the React-preset config (with `rootDir`).
 * @param {string[]} specs workspace-relative paths of the legacy specs.
 * @param {string} name the project's display name.
 * @returns {import('jest').Config}
 */
function withAngularLegacySpecs(config, specs, name) {
  const absolute = specs.map((spec) => path.join(workspaceRoot, spec));
  const escaped = absolute.map((file) => file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const react = {
    ...config,
    displayName: name,
    testPathIgnorePatterns: [...(config.testPathIgnorePatterns ?? []), ...escaped],
  };
  if (absolute.length === 0) {
    return react;
  }
  const angular = {
    ...angularPreset,
    displayName: `${name} (Angular TestBed, until u32 l)`,
    rootDir: config.rootDir,
    moduleNameMapper: config.moduleNameMapper,
    setupFilesAfterEnv: [
      path.join(__dirname, "test.setup.angular-legacy.ts"),
      ...(config.setupFilesAfterEnv ?? []),
    ],
    testMatch: absolute,
  };
  return { projects: [react, angular] };
}

module.exports = { withAngularLegacySpecs };
