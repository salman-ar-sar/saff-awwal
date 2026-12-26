const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['dist/*', 'ios/*', 'android/*', 'spikes/*'] },
  {
    // src/core is pure: no React, native modules, database, UI or clock.
    files: ['src/core/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['react', 'react-native', 'react-native/*', 'expo-*', '@/data/*', '@/screens/*', '@/components/*', '@/app/*', '@/i18n/*'] }],
      'no-restricted-properties': ['error', { object: 'Date', property: 'now', message: 'Pass the time in.' }],
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'Pass the time in.' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/core/zone/**'],
    rules: { 'no-restricted-globals': ['error', { name: 'Intl', message: 'Timezone and date formatting go through src/core/zone.' }] },
  },
]);
