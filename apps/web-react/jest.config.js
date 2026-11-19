const { pathsToModuleNameMapper } = require("ts-jest");

const { compilerOptions } = require("../../tsconfig.base");

const sharedConfig = require("../../libs/shared/jest.config.angular");

/**
 * The React shell imports the Angular-compiled libraries while the headless Angular host is still
 * part of the build (u31), so its specs use the same Angular-aware preset as apps/web.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  ...sharedConfig,
  displayName: "web-react",
  setupFilesAfterEnv: ["<rootDir>/test.setup.ts"],
  moduleFileExtensions: [...sharedConfig.moduleFileExtensions, "json"],
  moduleNameMapper: {
    // Replace ESM SDK with Node compatible SDK
    "@bitwarden/common/platform/services/sdk/default-sdk-client-factory":
      "<rootDir>/../../libs/common/spec/jest-sdk-client-factory",
    ...pathsToModuleNameMapper(
      {
        "@bitwarden/common/spec": ["libs/common/spec"],
        ...(compilerOptions?.paths ?? {}),
      },
      { prefix: "<rootDir>/../../" },
    ),
  },
  coverageDirectory: "../../coverage/apps/web-react",
};
