/**
 * 画面に出る文言に、絵文字と環境依存文字を書かない。
 *
 * - 絵文字は OS・ブラウザで絵柄が変わり（意味や印象まで変わる）、字形を持たないフォントでは □ になる
 * - 色をテーマに合わせられず、行の高さ・幅も周りの文字と揃わない
 * - 丸数字・ローマ数字・組文字・単位記号は、Shift_JIS で書き出す CSV・メールで化けるか落ちる
 * - 読み上げでは名前（「白いチェックマーク」など）が読まれる
 *
 * アイコンや記号が要るときは、文字でなく SVG の部品で描く（色は currentColor・飾りは読み上げから外す）。
 * 利用者が入力した文字はそのまま表示する（ここで見るのはソースに書いた文言だけ）。
 *
 * `\p{Emoji}` は使わない（`#`・`*`・数字まで当たる）。絵として描かれうる `\p{Extended_Pictographic}` を基本に、
 * それに入らない国旗の材料・絵文字にする合図（U+FE0F）・キーキャップ（U+20E3）・ローマ数字・丸数字・Dingbats・
 * 組文字と単位記号を足す。`© ® ™` と JIS の通常の記号（※ → × ○ ● ★ ・ 〜）は当たらない。
 * このファイル自身に当たらないよう、範囲は `\u{…}` の書き方だけで書く。
 */
import { describe, expect, it } from "vitest";
import { lineOf, readSource, sourceTexts } from "./lib/sources.ts";

const FORBIDDEN =
  /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{20E3}\u{2160}-\u{217F}\u{2460}-\u{24FF}\u{2700}-\u{27BF}\u{3200}-\u{33FF}]/gu;

/** `Extended_Pictographic` に入るが、表記として使ってよいもの。 */
const ALLOWED = new Set(["\u{00A9}", "\u{00AE}", "\u{2122}"]);

function hitsOf(text: string): { index: number; codePoint: string }[] {
  return [...text.matchAll(FORBIDDEN)]
    .filter((m) => !ALLOWED.has(m[0]))
    .map((m) => ({
      index: m.index,
      codePoint: `U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`,
    }));
}

/** 画面の文言を持つもの（画面・その HTML・画面に返る API のメッセージ）。 */
const SOURCES = [
  ...sourceTexts({ roots: ["frontend/src"] }),
  { rel: "frontend/index.html", text: readSource("frontend/index.html") },
  ...sourceTexts({ roots: ["backend/src/main"], ext: "java" }),
];

describe("画面の文言に絵文字と環境依存文字を書かない", () => {
  it("走査が空振りしていない", () => {
    expect(SOURCES.length).toBeGreaterThan(20);
    expect(SOURCES.some(({ rel }) => rel.endsWith(".java"))).toBe(true);
    for (const bad of [
      "\u{2705}",
      "\u{26A0}\u{FE0F}",
      "\u{2713}",
      "\u{2715}",
      "\u{2460}",
      "\u{2160}",
      "\u{3231}",
      "\u{3314}",
      "\u{1F1EF}\u{1F1F5}",
    ]) {
      expect(hitsOf(`a${bad}b`), bad).not.toEqual([]);
    }
    for (const ok of ["※", "→", "×", "○", "●", "★", "・", "〜", "\u{00A9}", "#", "*", "8/8", "定員 8 人"]) {
      expect(hitsOf(ok), ok).toEqual([]);
    }
  });

  it("ソースに書いていない", () => {
    const offenders = SOURCES.flatMap(({ rel, text }) =>
      hitsOf(text).map(({ index, codePoint }) => `${rel}:${lineOf(text, index)}（${codePoint}）`),
    );
    expect(offenders, "文字でなく SVG のアイコン部品で描く").toEqual([]);
  });
});
