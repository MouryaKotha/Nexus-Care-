import js from '@eslint/js';
import globals from 'globals';

export default [
    { ignores: ['node_modules/**', 'coverage/**', 'dist/**'] },
    js.configs.recommended,
    {
        files: ['backend/**/*.js', 'tests/**/*.js', 'eslint.config.js'],
        languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
        rules: {
            'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
            'no-console': 'off',
        },
    },
    {
        // Browser scripts share globals across <script> tags (utils.js, auth.js ...), so no-undef is off here.
        files: ['src/js/**/*.js'],
        languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, QRCode: 'readonly', Chart: 'readonly' } },
        rules: {
            'no-undef': 'off',
            'no-unused-vars': 'off',
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
];
