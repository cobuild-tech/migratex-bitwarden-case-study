import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

import type { StorybookConfig } from "@storybook/react-vite";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");

/**
 * Storybook for the React CL port. Story titles and export names match the Angular stories in
 * `libs/components`, so both builds share story ids and `scripts/visual-diff.mjs` can pair them.
 */
const config: StorybookConfig = {
  // The importer's React stories (u14) share ids with its Angular stories too.
  stories: ["../src/**/*.stories.tsx", "../../importer/src/react/**/*.stories.tsx"],
  addons: ["@storybook/addon-themes"],
  framework: { name: "@storybook/react-vite", options: {} },
  core: { disableTelemetry: true },
  // No docs addon, so prop tables are unused; react-docgen also fails on decorator syntax in deps.
  typescript: { reactDocgen: false },
  staticDirs: [
    join(root, "apps/web/src/images"),
    { from: join(root, "apps/web/src/images"), to: "/images" },
  ],
  viteFinal: async (viteConfig) => {
    const { mergeConfig } = await import("vite");
    const tsconfigPaths = (await import("vite-tsconfig-paths")).default;
    return mergeConfig(viteConfig, {
      plugins: [tsconfigPaths({ root, projects: [join(root, "tsconfig.base.json")] })],
      resolve: {
        // webpack-style `~` URLs in the CL's CSS, e.g. the Inter `@font-face` in `theme.css`.
        alias: [{ find: /^~@bitwarden\/([^/]+)\//, replacement: join(root, "libs/$1/") }],
      },
      css: {
        postcss: join(root, "libs/react-components/.storybook"),
        preprocessorOptions: {
          scss: { loadPaths: [join(root, "libs/components/src/styles")] },
        },
      },
    });
  },
};

export default config;
