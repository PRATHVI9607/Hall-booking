// Per-ABI release APKs plus a universal APK (PRD §19.2). Splits only apply to release tasks
// so debug builds for emulators keep installing the single APK Gradle produces.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// mantapa: abi splits';
const SPLITS = `
    ${MARKER}
    splits {
        abi {
            enable gradle.startParameter.taskNames.any { it.toLowerCase().contains("release") }
            reset()
            include "arm64-v8a", "armeabi-v7a"
            universalApk true
        }
    }
`;

function addAbiSplits(buildGradle) {
  if (buildGradle.includes(MARKER)) return buildGradle;
  if (!/^android\s*\{/m.test(buildGradle)) throw new Error('with-abi-splits: no android { block');
  return buildGradle.replace(/^android\s*\{/m, (match) => `${match}${SPLITS}`);
}

const withAbiSplits = (config) =>
  withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addAbiSplits(cfg.modResults.contents);
    return cfg;
  });

module.exports = withAbiSplits;
module.exports.addAbiSplits = addAbiSplits;
