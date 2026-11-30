const fs = require("fs");
const path = require("path");

const { buildConfig } = require(path.resolve(__dirname, "../../web/webpack.base"));

const workspaceRoot = path.resolve(__dirname, "../../..");

class AngularReachStatsPlugin {
  apply(compiler) {
    compiler.hooks.done.tap("AngularReachStatsPlugin", (stats) => {
      // HtmlWebpackPlugin creates a child compiler. Its plugins are cloned from the parent; do not
      // let that child's tiny stats object overwrite the application stats.
      if (stats.compilation.compiler.parentCompilation) {
        return;
      }

      const data = stats.toJson({
        all: false,
        ids: true,
        modules: true,
        nestedModules: true,
        reasons: true,
      });
      fs.mkdirSync(stats.compilation.outputOptions.path, { recursive: true });
      fs.writeFileSync(
        path.join(stats.compilation.outputOptions.path, "stats.json"),
        JSON.stringify(data),
      );
    });
  }
}

/**
 * Web vault webpack config for OSS (`apps/web/webpack.config.js`) and commercial
 * (`bitwarden_license/bit-web/webpack.config.js`), on top of `apps/web/webpack.base.js` (WASM/SDK,
 * env config, locales, assets, connectors, CSP dev headers):
 *  - the "app/main" entry is the React `main.tsx`;
 *  - index.html is apps/web/src/index.html (it must sit next to apps/web/src/images so html-loader
 *    resolves asset URLs);
 *  - PostCSS/Tailwind also scan apps/web-react and the React sources;
 *  - `apps/web-react/src/styles.css` (a Vite-only duplicate of the shared "styles" entry) is
 *    replaced with an empty file so global CSS is not emitted twice.
 */
module.exports.buildReactConfig = function buildReactConfig({
  configName,
  entry,
  tsConfig,
  importAliases,
  context,
}) {
  const isNxBuild = context && context.options;
  const config = buildConfig({
    configName,
    app: {
      entry:
        isNxBuild && context.options.main
          ? path.resolve(context.context.root, context.options.main)
          : entry,
    },
    tsConfig: isNxBuild ? tsConfig : path.resolve(workspaceRoot, tsConfig),
    ...(isNxBuild
      ? {
          outputPath: path.resolve(context.context.root, context.options.outputPath),
          env: context.options.env,
        }
      : {}),
    importAliases,
    react: {
      postcssConfig: path.resolve(__dirname, "postcss.config.js"),
      indexTemplate: path.resolve(__dirname, "../../web/src/index.html"),
      replaceModules: [
        [/web-react[\\/]src[\\/]styles\.css$/, path.resolve(__dirname, "empty.css")],
      ],
    },
  });

  // This repository's custom webpack config predates NxWebpackPlugin, which normally handles
  // `--stats-json`. Emit a scoped stats file containing the module and issuer data
  // needed by the u32 Angular-reach gate.
  if (isNxBuild && context.options.statsJson) {
    config.plugins.push(new AngularReachStatsPlugin());
  }

  return config;
};
