// Minimal flat ESLint config shared across the monorepo. Kept intentionally
// light in Part 1 — tightened alongside the security/hardening pass (Part 30).
const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const reactHooksPlugin = require("eslint-plugin-react-hooks");

module.exports = [
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/.expo/**",
      "**/.turbo/**",
      "**/node_modules/**",
      "**/*.d.ts",
      "apps/document-worker/**",
      "apps/admin/dist/**",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-console": "off",
    },
  },
  {
    // .tsx-only: react-hooks/exhaustive-deps only makes sense where React
    // hooks are actually used (apps/mobile, packages/ui) — several existing
    // components already carry `// eslint-disable-next-line
    // react-hooks/exhaustive-deps` comments that silently errored with
    // "Definition for rule ... was not found" because this plugin was never
    // registered; "warn" (not "error") matches this config's existing
    // lenient posture (no-unused-vars is "warn" too).
    files: ["**/*.tsx"],
    plugins: {
      "react-hooks": reactHooksPlugin,
    },
    rules: {
      "react-hooks/exhaustive-deps": "warn",
    },
  },
];
