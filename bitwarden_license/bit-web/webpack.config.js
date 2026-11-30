const path = require("path");

const { buildReactConfig } = require(
  path.resolve(__dirname, "../../apps/web-react/webpack/react-build"),
);

// Commercial web vault. Select with `nx build web -c commercial` / `commercial-dev`, or `npm run build:bit`.
module.exports = (webpackConfig, context) =>
  buildReactConfig({
    configName: "Commercial",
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
