/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

// Vite inlines @import itself, so postcss-import isn't needed here.
module.exports = {
  plugins: [
    require("postcss-nested"),
    require("tailwindcss")({ config: path.resolve(__dirname, "tailwind.config.js") }),
    require("autoprefixer"),
  ],
};
