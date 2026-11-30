const { pathsToModuleNameMapper } = require("ts-jest");

const { compilerOptions } = require("../../tsconfig.base");

const legacySpecs = require("../../apps/web/angular-legacy-specs.json");
const { withAngularLegacySpecs } = require("../../apps/web/jest.angular-legacy");
const sharedConfig = require("../../libs/shared/jest.config.react");

/** @type {import('jest').Config} */
module.exports = withAngularLegacySpecs(
  {
    ...sharedConfig,
    rootDir: __dirname,
    setupFilesAfterEnv: ["../../apps/web/test.setup.ts"],
    moduleNameMapper: pathsToModuleNameMapper(
      {
        "@bitwarden/common/spec": ["libs/common/spec"],
        "@bitwarden/common": ["libs/common/src/*"],
        "@bitwarden/admin-console/common": ["libs/admin-console/src/common"],
        ...(compilerOptions?.paths ?? {}),
      },
      {
        prefix: "<rootDir>/../../",
      },
    ),
  },
  legacySpecs.bitWeb,
  "bit-web",
);
