const path = require("path");

const { buildReactConfig } = require(
  path.resolve(__dirname, "../../apps/web-react/webpack/react-build"),
);

// Commercial React build. Select with `nx build web -c commercial-react` / `commercial-react-dev`.
module.exports = (webpackConfig, context) =>
  buildReactConfig({
    configName: "Commercial (React)",
    entry: path.resolve(__dirname, "src/main.tsx"),
    tsConfig: "bitwarden_license/bit-web/tsconfig.react.json",
    importAliases: [
      {
        name: "@bitwarden/sdk-internal",
        alias: "@bitwarden/commercial-sdk-internal",
      },
    ],
    context,
  });
