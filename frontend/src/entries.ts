import { generatePath, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { api, ApiError, call } from "./api/client.ts";
import { actionFailure, formFailure } from "./failure.ts";
import { stripText } from "./formText.ts";
import { PATHS } from "./paths.ts";
import { forgetEntry, rememberEntry } from "./savedEntries.ts";

/** 申し込む（参加表の送信）。受けられたら本人用のページへ移る。 */
export async function createEntryAction({ params, request }: ActionFunctionArgs) {
  const form = await request.formData();
  try {
    const entry = await call(
      api.POST("/api/events/{eventId}/entries", {
        params: { path: { eventId: params["eventId"] ?? "" } },
        body: { requestId: String(form.get("requestId") ?? ""), name: stripText(String(form.get("name") ?? "")) },
        signal: request.signal,
      }),
    );
    rememberEntry(entry);
    return redirect(generatePath(PATHS.entry, { entryToken: entry.token }));
  } catch (error) {
    // 開いたあとで締め切られたら、参加表を読み直して締切済みの状態に移る。
    if (error instanceof ApiError && error.status === 409 && error.problem?.["code"] === "event-closed") return null;
    return formFailure(error, ["name"]);
  }
}

/** 本人用のページ（`/entries/:entryToken`）の読み込み。申込と、その募集。 */
export async function entryLoader({ params, request }: LoaderFunctionArgs) {
  return readEntry(params["entryToken"] ?? "", request.signal);
}

export function readEntry(entryToken: string, signal: AbortSignal) {
  return call(
    api.GET("/api/entries/{entryToken}/view", {
      params: { path: { entryToken } },
      signal,
    }),
  );
}

/** 辞退する（本人用のページの送信）。済んだらページを読み直す（React Router が loader を呼び直す）。 */
export async function withdrawAction({ params, request }: ActionFunctionArgs) {
  try {
    const entry = await call(
      api.PUT("/api/entries/{entryToken}/withdrawal", {
        params: { path: { entryToken: params["entryToken"] ?? "" } },
        signal: request.signal,
      }),
    );
    forgetEntry(entry.eventId, entry.token);
    return null;
  } catch (error) {
    return actionFailure(error);
  }
}
