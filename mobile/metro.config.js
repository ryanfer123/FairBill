const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const resolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Expo Router's query-string 7 expects a CommonJS function. The fixed
  // decoder provides an ESM default export.
  if (moduleName === 'decode-uri-component' && /[/\\]query-string[/\\]index\.js$/.test(context.originModulePath)) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/query-string-decoder.cjs') };
  }
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
