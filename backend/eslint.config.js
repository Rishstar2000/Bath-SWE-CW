// Static checks for the API (CM22007 W11): ESLint's recommended rules, plus the development
// view's dependency rules (report Section 2.4.3, Figure 12), so CI fails if a module breaks them.
//   1. No layer imports one above it: routes > domain > services > db. lib/ holds shared helpers.
//      Routes may bridge down to services and db (layer bridging), nothing may reach up.
//   2. The Allergen Safety Filter imports only the food catalogue (D1).
//   3. Only pricing (services/food/prices.js) knows where prices come from (D6).
import js from '@eslint/js';
import globals from 'globals';

const LIVE_SOURCE = { group: ['**/livePrices.js'], message: 'Go through services/food/prices.js (D6).' };
const up = (layers, why) => ({ group: layers.map((l) => `**/${l}/**`), message: `${why} must not import a layer above it.` });

const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

export default [
  { ignores: ['coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
  { files: ['src/**/*.js'], rules: restrict(LIVE_SOURCE) },
  { files: ['src/domain/**/*.js'], rules: restrict(LIVE_SOURCE, up(['routes'], 'Domain')) },
  { files: ['src/services/**/*.js'], rules: restrict(LIVE_SOURCE, up(['routes', 'domain'], 'A service')) },
  { files: ['src/db/**/*.js', 'src/lib/**/*.js'], rules: restrict(LIVE_SOURCE, up(['routes', 'domain', 'services'], 'db/ and lib/')) },
  {
    files: ['src/services/food/allergens.js'],
    rules: restrict({ group: ['./*', '../**', '!./catalogue.js'], message: 'The safety filter imports only the food catalogue (D1).' }),
  },
  { files: ['src/services/food/prices.js', 'src/services/food/livePrices.js'], rules: restrict(up(['routes', 'domain'], 'A service')) },
  { files: ['test/**/*.js', 'vitest.config.js'], languageOptions: { globals: { ...globals.node } } },
];
