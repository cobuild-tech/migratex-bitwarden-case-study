import path from "path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const workspaceRoot = path.resolve(__dirname, "../..");

export default defineConfig({
  root: __dirname,
  plugins: [react(), tsconfigPaths({ root: workspaceRoot })],
  resolve: {
    alias: [
      // Shared CSS uses webpack-style `~@bitwarden/<lib>/...` urls for fonts and icons.
      {
        find: /^~@bitwarden\/(components|angular)\//,
        replacement: `${workspaceRoot}/libs/$1/`,
      },
    ],
  },
  css: {
    postcss: path.resolve(__dirname, "postcss.config.js"),
  },
  build: {
    outDir: path.resolve(workspaceRoot, "dist/apps/web-react"),
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 8090,
  },
});
