const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// expo-router optionally requires expo-symbols (native tabs only, unused here). Stub it so its
// ~1 MB Material Symbols font stays out of the APK (PRD §12.4 size budget).
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === 'expo-symbols'
    ? { type: 'empty' }
    : (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);

// inlineRem 16 keeps Tailwind's spacing on the 4-pt grid (p-4 = 16dp).
module.exports = withNativeWind(config, { input: './global.css', inlineRem: 16 });
