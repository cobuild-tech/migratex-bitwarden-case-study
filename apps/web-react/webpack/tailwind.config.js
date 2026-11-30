/* eslint-disable no-undef, @typescript-eslint/no-var-requires */
const path = require("path");

// The web vault config already scans apps/web/src and bit-web plus every shared lib. The build adds
// the React entry package.
const config = require("../../web/tailwind.config");

config.content = [...config.content, path.resolve(__dirname, "../src/**/*.{ts,tsx}")];

module.exports = config;
