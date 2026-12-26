const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The game rules live outside this folder and are shared with the web game.
config.watchFolders = [path.resolve(__dirname, "../../packages/engine")];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];

module.exports = config;
