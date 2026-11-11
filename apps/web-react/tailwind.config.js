/* eslint-disable no-undef, @typescript-eslint/no-var-requires */
const path = require("path");

const config = require("../../libs/components/tailwind.config.base");

// Add web-react-specific paths here. Shared libs should go in tailwind.config.base.js instead
config.content = [...config.content, path.resolve(__dirname, "./src/**/*.{html,ts,tsx}")];
config.corePlugins.preflight = true;

module.exports = config;
