const { pathsToModuleNameMapper } = require("ts-jest");

const { compilerOptions } = require("../../tsconfig.base");

const sharedConfig = require("../../libs/shared/jest.config.react");

/** @type {import('jest').Config}
 */
module.exports = {
  ...sharedConfig,
  displayName: "web-react",
  setupFilesAfterEnv: ["<rootDir>/test.setup.ts"],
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
