const { pathsToModuleNameMapper } = require("ts-jest");

const { compilerOptions } = require("../../tsconfig.base");

const sharedConfig = require("../../libs/shared/jest.config.react");

const legacySpecs = require("./angular-legacy-specs.json");
const { withAngularLegacySpecs } = require("./jest.angular-legacy");

/** @type {import('jest').Config} */
module.exports = withAngularLegacySpecs(
  {
    ...sharedConfig,
    rootDir: __dirname,
    setupFilesAfterEnv: ["<rootDir>/test.setup.ts"],
    moduleNameMapper: {
      // Replace ESM SDK with Node compatible SDK
      "@bitwarden/common/platform/services/sdk/default-sdk-client-factory":
        "<rootDir>/../../libs/common/spec/jest-sdk-client-factory",
      ...pathsToModuleNameMapper(
        {
          // lets us use @bitwarden/common/spec in web tests
          "@bitwarden/common/spec": ["libs/common/spec"],
          ...(compilerOptions?.paths ?? {}),
        },
        {
          prefix: "<rootDir>/../../",
        },
      ),
    },
  },
  legacySpecs.web,
  "web",
);
