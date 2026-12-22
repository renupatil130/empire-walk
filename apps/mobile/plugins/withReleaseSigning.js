/**
 * Signs release builds with your own upload key when one is provided, instead of the shared debug key.
 *
 * Provide these as Gradle properties (CI passes them with -P, or put them in ~/.gradle/gradle.properties):
 *   EW_UPLOAD_STORE_FILE      absolute path to the .jks / .keystore file
 *   EW_UPLOAD_STORE_PASSWORD  keystore password
 *   EW_UPLOAD_KEY_ALIAS       key alias
 *   EW_UPLOAD_KEY_PASSWORD    key password
 * Without them, release builds fall back to the debug key, which is fine for test APKs but not for Google Play.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// @empire-walk release signing';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes(MARK)) return cfg;
    g = g.replace(
      /signingConfigs \{\n(\s*)debug \{/,
      (m, indent) => `signingConfigs {\n${indent}${MARK}\n${indent}release {\n` +
        `${indent}    if (findProperty('EW_UPLOAD_STORE_FILE')) {\n` +
        `${indent}        storeFile file(findProperty('EW_UPLOAD_STORE_FILE'))\n` +
        `${indent}        storePassword findProperty('EW_UPLOAD_STORE_PASSWORD')\n` +
        `${indent}        keyAlias findProperty('EW_UPLOAD_KEY_ALIAS')\n` +
        `${indent}        keyPassword findProperty('EW_UPLOAD_KEY_PASSWORD')\n` +
        `${indent}    }\n${indent}}\n${indent}debug {`,
    );
    g = g.replace(
      /(release \{\n(?:\s*\/\/[^\n]*\n)*\s*)signingConfig signingConfigs\.debug/,
      `$1signingConfig findProperty('EW_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
    );
    cfg.modResults.contents = g;
    return cfg;
  });
};
