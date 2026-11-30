import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";
import security from "eslint-plugin-security";

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  security.configs.recommended,
  globalIgnores([
    ".next/",
    "node_modules/",
    ".data/",
    "coverage/",
    "playwright-report/",
    "test-results/",
    "attacks/out/",
  ]),
]);
