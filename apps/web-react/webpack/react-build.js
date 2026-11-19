const path = require("path");

const { buildConfig } = require(path.resolve(__dirname, "../../web/webpack.base"));

const workspaceRoot = path.resolve(__dirname, "../../..");

/**
 * Shared React-mode webpack config for OSS and commercial (bit).
 *
 * Reuses `apps/web/webpack.base.js` unchanged in behaviour (WASM/SDK, env-config, locales, assets,
 * connectors, CSP dev headers, service-worker-free manifest copy). Differences from the Angular
 * build:
 *  - the "app/main" entry is a React `main.tsx` and there is no `entryModule: AppModule`;
 *  - index.html is apps/web/src/index.react.html (must sit next to apps/web/src/images so html-loader
 *    resolves asset URLs): the Angular template with `<app-root>` swapped
 *    for `<div id="root">` (same loading shell, `layout_frontend` body class, meta tags, manifest
 *    and icon links), still run through html-loader so asset URLs are rewritten like Angular's;
 *  - PostCSS/Tailwind also scan apps/web-react and the React sources;
 *  - `apps/web-react/src/styles.css` (a Vite-only duplicate of the shared "styles" entry) is
 *    replaced with an empty file so global CSS is not emitted twice.
 *
 * The AngularWebpackPlugin and `@ngtools/webpack` loader stay on because Angular libs, the ~25
 * Angular component islands (AngularComponentHost) and the headless Angular host still run until
 * u32 removes Angular.
 */
module.exports.buildReactConfig = function buildReactConfig({
  configName,
  entry,
  tsConfig,
  importAliases,
  context,
}) {
  const isNxBuild = context && context.options;
  return buildConfig({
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
      indexTemplate: path.resolve(__dirname, "../../web/src/index.react.html"),
      replaceModules: [
        [/web-react[\\/]src[\\/]styles\.css$/, path.resolve(__dirname, "empty.css")],
      ],
    },
  });
};
