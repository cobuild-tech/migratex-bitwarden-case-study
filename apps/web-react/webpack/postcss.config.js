/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

// Same pipeline as apps/web/postcss.config.js (postcss-import resolves the `@import "libs/..."`
// lines), but Tailwind scans the React sources too.
module.exports = {
  plugins: [
    require("postcss-import")({
      path: [
        path.resolve(__dirname, "../../../libs"),
        path.resolve(__dirname, "../../web/src/scss"),
      ],
    }),
    require("postcss-nested"),
    require("tailwindcss")({ config: path.resolve(__dirname, "tailwind.config.js") }),
    require("autoprefixer"),
  ],
};
