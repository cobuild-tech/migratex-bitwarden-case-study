/* eslint-disable no-undef, @typescript-eslint/no-var-requires */
const path = require("path");

// The web vault config already scans apps/web/src and bit-web (including apps/web/src/react) plus
// every shared lib. The React build adds the React entry package.
const config = require("../../web/tailwind.config");

config.content = [
  ...config.content,
  path.resolve(__dirname, "../src/**/*.{html,ts,tsx}"),
  path.resolve(__dirname, "../../../bitwarden_license/bit-web/src/**/*.{html,ts,tsx}"),
];

module.exports = config;
