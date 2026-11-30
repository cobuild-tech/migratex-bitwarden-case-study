/* eslint-env node */
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

/**
 * Jest preset for the React web vault (apps/web, bit-web, apps/web-react): plain ts-jest on jsdom,
 * with no Angular compiler, zone.js or TestBed. `<rootDir>/tsconfig.spec.json` is the TS config.
 *
 * Shared Angular libraries that React still reaches through barrels import Angular's partially
 * compiled ESM bundles (`.mjs`). Those go through Babel with the Angular linker, as in the webpack
 * build, so no Angular compiler runs at test time.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  testMatch: ["**/+(*.)+(spec).+(ts|tsx)"],
  moduleFileExtensions: ["ts", "tsx", "js", "mjs", "json", "html"],

  // jsdom marks window, document, location, and top as non-configurable; this
  // environment relaxes them so tests can replace them with Object.defineProperty.
  testEnvironment: path.resolve(__dirname, "jsdom-configurable.environment.ts"),

  setupFiles: [path.resolve(__dirname, "polyfill-node-globals.ts")],

  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: "<rootDir>/tsconfig.spec.json",
        astTransformers: {
          before: [path.resolve(__dirname, "es2020-transformer.ts")],
        },
      },
    ],
    "^.+\\.m?js$": [
      "babel-jest",
      {
        presets: [["@babel/preset-env", { targets: { node: "current" } }]],
        plugins: ["@angular/compiler-cli/linker/babel"],
      },
    ],
  },

  // oauth4webapi and the Angular packages' fesm bundles are ESM-only.
  transformIgnorePatterns: ["node_modules/(?!(.*\\.mjs$|oauth4webapi/.*))"],

  testPathIgnorePatterns: [
    "/node_modules/", // default value
    ".*.type.spec.ts", // ignore type tests (which are checked at compile time and not run by jest)
  ],

  // Improves on-demand performance, for watches prefer 25%, overridable by setting --maxWorkers
  maxWorkers: "50%",
};
