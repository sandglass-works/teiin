import { data, isRouteErrorResponse } from "react-router";
import { ApiError, ApiResponseError } from "./api/client.ts";

/**
 * 画面で見せる失敗の種類。API の `title`・`detail` は開発者向けなのでそのまま出さず、状態コードからこれに寄せる。
 *
 * - `not-found`: URL の先が無い（画面のパスが無い・API が 404 か 410）。やり直しても変わらない
 * - `offline`: API に届かなかった。電波が戻ればやり直せる
 * - `broken`: それ以外（API の 5xx・想定していない応答）。やり直せば通るかもしれない
 */
export type Failure = "not-found" | "offline" | "broken";

export function classify(error: unknown): Failure {
  if (isRouteErrorResponse(error) && error.status === 404) return "not-found";
  if (error instanceof ApiError) {
    if (error.status === 0) return "offline";
    if (error.status === 404 || error.status === 410) return "not-found";
  }
  return "broken";
}

/** フォームの送信失敗。エラー状態を返すとルーターは loader を呼び直さず、入力と再送キーが残る。 */
export function actionFailure(error: unknown) {
  if (error instanceof ApiError) return data({ failure: classify(error) }, { status: error.status || 503 });
  if (error instanceof ApiResponseError) return data({ failure: "broken" as const }, { status: 502 });
  throw error;
}

/** 入力欄が特定できる400は、そのフォームにある欄だけを知らせる。 */
export function formFailure(error: unknown, names: readonly string[]) {
  if (error instanceof ApiError && error.status === 400) {
    const fields = error.problem?.["fields"];
    if (Array.isArray(fields)) {
      const invalid = names.filter((name) => fields.includes(name));
      if (invalid.length) return data({ fields: invalid }, { status: 400 });
    }
  }
  return actionFailure(error);
}

/** 失敗の見出しと色。アイコンは `FailureIcon`（ui.tsx）。 */
export const FAILURE_LOOK: Record<Failure, { heading: string; tone: string }> = {
  "not-found": { heading: "見つかりません", tone: "bg-slate-100 text-slate-700" },
  offline: { heading: "つながりません", tone: "bg-wait-surface text-wait" },
  broken: { heading: "うまくいきませんでした", tone: "bg-danger-surface text-danger" },
};
