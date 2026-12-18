---
paths:
  - "frontend/**"
---

# 画面（React・Vite）

- スマホの幅（390px）で先に作る。見た目は Tailwind のクラスで書き、独自の CSS ファイルを足さない。
- 文字で説明しない（CLAUDE.md「画面の作り方」）。説明文・副ラベルを足したくなったら、配置・大きさ・色・アイコンで伝えられないかを先に考える。
- 絵文字・チェックやバツの記号・丸数字などの環境依存文字を文言に書かない。アイコンは SVG で描く（色は `currentColor`）。理由と対象は `tests/no-env-dependent-chars.test.ts`。
- 送るボタンは送信中に押せなくし、押したことを見た目で返す（二重タップと戻る操作で二重に送られないこと）。
- API は同じオリジンの `/api` で呼ぶ（dev は Vite が、一式は nginx が API へ渡す）。API の URL を書き込まない。
- lint は oxlint、型検査は TypeScript 7（`tsc -b`）。`pnpm --filter frontend <test|lint|typecheck|build>` で回す。
