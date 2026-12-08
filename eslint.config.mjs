// リポジトリの道具（エージェントのフック・スクリプト・テスト）の eslint。型情報つき（projectService）で tsconfig の対象を見る。
// 画面（frontend/）は Vite の公式の雛形どおり oxlint で見るので、ここでは外す。
// 使い捨ての作業ディレクトリは .gitignore と同じものを globalIgnores に書く（eslint は .gitignore を読まない。
// 漏れは tests/quality-gate-ignores.test.ts が落とす）。
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "frontend/**",
    "backend/**",
    ".claude/worktrees/**",
    "scratch/**",
    "personal-memos/**",
    "dist/**",
    "test-results/**",
    "playwright-report/**",
    ".idea/**",
    ".vscode/**",
  ]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
  },
  {
    // tsconfig の対象外（設定ファイルの .mjs）は型情報なしで見る。
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
