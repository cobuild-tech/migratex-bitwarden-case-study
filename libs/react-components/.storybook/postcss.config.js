/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

// Same Tailwind config as the Angular Storybook, so both builds generate the same utilities.
module.exports = {
  plugins: [
    require("tailwindcss")({ config: path.resolve(__dirname, "../../../tailwind.config.js") }),
    require("autoprefixer"),
  ],
};
