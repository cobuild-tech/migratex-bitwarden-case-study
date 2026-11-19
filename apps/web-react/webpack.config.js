const path = require("path");

const { buildReactConfig } = require(path.resolve(__dirname, "webpack/react-build"));

// OSS React build. Select with `nx build web -c oss-react` / `oss-react-dev`.
module.exports = (webpackConfig, context) =>
  buildReactConfig({
    configName: "OSS (React)",
    entry: path.resolve(__dirname, "src/main.tsx"),
    tsConfig: "apps/web-react/tsconfig.webpack.json",
    context,
  });
