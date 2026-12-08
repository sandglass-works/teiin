import { generatePath, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { api, ApiError, call } from "./api/client.ts";
import { classify, type Failure } from "./failure.ts";
import { PATHS } from "./paths.ts";

/**
 * この端末から申し込んだ募集の、取り消しリンクの値の置き場（localStorage）。
 * 参加表を開き直したときに、自分の申込へ戻る入口を出すために持つ。使えない環境（保存を禁じた設定など）では黙って諦める。
 */
const storageKey = (eventId: string) => `teiin:entry:${eventId}`;

export function savedEntryToken(eventId: string): string | undefined {
  try {
    return localStorage.getItem(storageKey(eventId)) ?? undefined;
  } catch {
    return undefined;
  }
}

function saveEntryToken(eventId: string, token: string | undefined): void {
  try {
    if (token === undefined) localStorage.removeItem(storageKey(eventId));
    else localStorage.setItem(storageKey(eventId), token);
  } catch {
    // 置けなくても申込はできている。取り消しリンクは本人用のページに出る。
  }
}

/** 申し込む（参加表の送信）。受けられたら本人用のページへ移る。 */
export async function createEntryAction({
  params,
  request,
}: ActionFunctionArgs): Promise<Response | { failure: Failure }> {
  const form = await request.formData();
  try {
    const entry = await call(
      api.POST("/api/events/{eventId}/entries", {
        params: { path: { eventId: params["eventId"] ?? "" } },
        body: { requestId: String(form.get("requestId") ?? ""), name: String(form.get("name") ?? "") },
        signal: request.signal,
      }),
    );
    saveEntryToken(entry.eventId, entry.token);
    return redirect(generatePath(PATHS.entry, { entryToken: entry.token }));
  } catch (error) {
    // 入力はフォームに残したまま、その場で失敗を見せる。同じ requestId で送り直せるので、押し直しても二重にならない。
    if (error instanceof ApiError) return { failure: classify(error) };
    throw error;
  }
}

/** 本人用のページ（`/entries/:entryToken`）の読み込み。申込と、その募集。 */
export async function entryLoader({ params, request }: LoaderFunctionArgs) {
  const entry = await call(
    api.GET("/api/entries/{entryToken}", {
      params: { path: { entryToken: params["entryToken"] ?? "" } },
      signal: request.signal,
    }),
  );
  const event = await call(
    api.GET("/api/events/{eventId}", { params: { path: { eventId: entry.eventId } }, signal: request.signal }),
  );
  return { entry, event };
}

/** 辞退する（本人用のページの送信）。済んだらページを読み直す（React Router が loader を呼び直す）。 */
export async function withdrawAction({ params, request }: ActionFunctionArgs): Promise<{ failure: Failure } | null> {
  try {
    const entry = await call(
      api.PUT("/api/entries/{entryToken}/withdrawal", {
        params: { path: { entryToken: params["entryToken"] ?? "" } },
        signal: request.signal,
      }),
    );
    if (savedEntryToken(entry.eventId) === entry.token) saveEntryToken(entry.eventId, undefined);
    return null;
  } catch (error) {
    if (error instanceof ApiError) return { failure: classify(error) };
    throw error;
  }
}
