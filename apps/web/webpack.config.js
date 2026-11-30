const path = require("path");

const { buildReactConfig } = require(path.resolve(__dirname, "../web-react/webpack/react-build"));

// OSS web vault. Select with `nx build web -c oss` / `oss-dev`, or `npm run build:oss`.
module.exports = (webpackConfig, context) =>
  buildReactConfig({
    configName: "OSS",
    entry: path.resolve(__dirname, "../web-react/src/main.tsx"),
    tsConfig: "apps/web-react/tsconfig.webpack.json",
    context,
  });
