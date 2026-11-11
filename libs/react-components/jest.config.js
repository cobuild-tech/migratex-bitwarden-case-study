const { pathsToModuleNameMapper } = require("ts-jest");

const { compilerOptions } = require("../../tsconfig.base");

/** @type {import('jest').Config} */
module.exports = {
  displayName: "react-components",
  preset: "../../jest.preset.js",
  testEnvironment: "jsdom",
  setupFiles: ["<rootDir>/../shared/polyfill-node-globals.ts"],
  setupFilesAfterEnv: ["<rootDir>/test.setup.ts"],
  transform: {
    "^.+\\.[tj]sx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.spec.json" }],
  },
  moduleFileExtensions: ["ts", "tsx", "js", "html"],
  moduleNameMapper: pathsToModuleNameMapper(compilerOptions?.paths || {}, {
    prefix: "<rootDir>/../../",
  }),
  coverageDirectory: "../../coverage/libs/react-components",
};
