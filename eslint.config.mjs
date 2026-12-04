import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

import quality from "./eslint-rules/index.cjs";

// Os quality gates (eslint-rules/) vêm do vibe-coding-toolkit, copiados sem
// mudança. Regra nova com violação entra como "warn" e leva a contagem ao lado:
// é a linha de base. Quando a contagem zerar, a regra volta para "error".

const testFiles = [
  "**/*{.,-}{test,spec}.{js,jsx,ts,tsx,mjs,cjs,mts,cts}",
  "**/{__tests__,__mocks__,fixtures,mocks}/**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}",
];

const eslintConfig = defineConfig([
  // Base dos quality gates. Os presets do Next vêm depois e prevalecem onde
  // configuram a mesma regra.
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...nextVitals,
  ...nextTs,
  // Desliga as regras de estilo que conflitam com o Prettier.
  prettier,
  {
    files: ["src/**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],
    plugins: { quality },
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-var": "error",
      "prefer-const": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      complexity: ["error", 12],
      "max-depth": ["error", 4],
      "max-statements": ["error", 20],
      "max-params": ["error", 4],
      "max-lines-per-function": [
        "error",
        { max: 150, skipBlankLines: true, skipComments: true },
      ],
      "max-nested-callbacks": ["error", 3],
      "quality/max-lines": ["error", { max: 350 }],
      "quality/no-direct-console": [
        "error",
        { logger: "o adaptador de log do projeto (src/lib/log.ts)" },
      ],
      // O cliente do banco (src/db/index.ts) fica fora das telas e das rotas:
      // elas passam por src/lib.
      "quality/no-direct-data-access": [
        "error",
        {
          modules: ["@/db", "@/db/index"],
          bindings: ["db"],
          layers: ["/src/app/", "/src/ui/"],
          extensions: [".tsx"],
        },
      ],
    },
  },
  {
    // O adaptador de log (src/lib/log.ts) e os scripts de terminal fora do
    // Next, em que o console é a interface. carregar-env.ts roda antes de
    // qualquer outra infraestrutura. Este bloco precisa vir depois do que liga
    // a regra, senão o "error" prevalece.
    files: [
      "src/lib/log.ts",
      "src/db/seed.ts",
      "src/db/criar-god.ts",
      "src/db/carregar-env.ts",
    ],
    rules: {
      "quality/no-direct-console": "off",
    },
  },
  {
    // O mesmo teto de tamanho para os testes. Também vem depois do bloco de
    // src pelo mesmo motivo de ordem.
    files: testFiles,
    plugins: { quality },
    rules: {
      "quality/max-lines": ["error", { max: 350, includeTests: true }],
    },
  },
  {
    files: testFiles,
    rules: {
      // Disparam com describe/it aninhados e com preparos longos sem apontar
      // problema real.
      "max-statements": "off",
      "max-lines-per-function": "off",
      "max-nested-callbacks": "off",
    },
  },
  {
    files: ["eslint-rules/**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { module: "readonly", require: "readonly" },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Relatórios e traces do Playwright (gerados).
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
    // Cobertura de testes (gerada).
    "coverage/**",
    // Skills do Claude Code (design system de referência, não é código do app).
    ".claude/**",
    // Ferramenta local do vídeo tutorial: fora do git e do deploy, não é o app.
    "video/**",
  ]),
]);

export default eslintConfig;
