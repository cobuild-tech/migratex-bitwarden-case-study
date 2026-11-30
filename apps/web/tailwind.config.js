/* eslint-disable no-undef, @typescript-eslint/no-var-requires */
const path = require("path");

const config = require("../../libs/components/tailwind.config.base");

// Add web-specific paths here. Shared libs should go in tailwind.config.base.js instead.
// The web vault renders React (TS/TSX); its only HTML is the page shells (index, 404, connectors).
const webContent = [
  path.resolve(__dirname, "./src/**/*.{ts,tsx}"),
  path.resolve(__dirname, "./src/*.html"),
  path.resolve(__dirname, "./src/connectors/**/*.html"),
  path.resolve(__dirname, "../../bitwarden_license/bit-web/src/**/*.{ts,tsx}"),
];

config.content = [...config.content, ...webContent];
config.webContent = webContent;
config.corePlugins.preflight = true;

module.exports = config;
