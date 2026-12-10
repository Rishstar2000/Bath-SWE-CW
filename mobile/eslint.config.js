// Static checks for the app (CM22007 W11): Expo's recommended ESLint rules, run in CI.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([expoConfig, { ignores: ['dist/*', 'public/*', '.expo/*'] }]);
