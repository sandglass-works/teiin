import { generatePath, replace, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { api, call } from "./api/client.ts";
import { formFailure } from "./failure.ts";
import { stripText } from "./formText.ts";
import { PATHS } from "./paths.ts";

/** 日時は日本時間で入れて見せる（API とは UTC でやりとりする）。 */
const TIME_ZONE = "Asia/Tokyo";

/** `<input type="datetime-local">` の値（日本時間とみなす）を、API に渡す UTC の ISO 文字列にする。 */
export function toStartsAt(local: string): string {
  const withSeconds = local.length === 16 ? `${local}:00` : local;
  return new Date(`${withSeconds}+09:00`).toISOString();
}

const START_FORMAT = new Intl.DateTimeFormat("ja-JP", {
  timeZone: TIME_ZONE,
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** API の日時（UTC）を日本時間で短く見せる（例: `12/5(土) 14:00`）。 */
export function formatStartsAt(iso: string): string {
  const parts = Object.fromEntries(START_FORMAT.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts["month"]}/${parts["day"]}(${parts["weekday"]}) ${parts["hour"]}:${parts["minute"]}`;
}

/**
 * 送信ごとの値（UUID v4）。API はこれで二重送信を1つにまとめる。
 * `crypto.randomUUID` は https か localhost でしか使えないので、手元の LAN でスマホから開いても動くよう乱数から作る。
 */
export function newRequestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function eventDetails(form: FormData) {
  return {
    title: stripText(text(form, "title")),
    startsAt: toStartsAt(text(form, "startsAt")),
    place: stripText(text(form, "place")),
    capacity: Number(text(form, "capacity")),
  };
}

const eventFields = ["title", "startsAt", "place", "capacity"];

/** 募集を作る（`/` の送信）。作れたら幹事用画面へ移る。戻るで入力の画面に戻らないよう、履歴は置き換える。 */
export async function createEventAction({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  try {
    const event = await call(
      api.POST("/api/events", {
        body: {
          requestId: text(form, "requestId"),
          ...eventDetails(form),
        },
        signal: request.signal,
      }),
    );
    return replace(generatePath(PATHS.manage, { organizerToken: event.organizerToken }));
  } catch (error) {
    // 入力はフォームに残したまま、その場で失敗を見せる。同じ requestId で送り直せるので、押し直しても二重にならない。
    return formFailure(error, eventFields);
  }
}

/** 参加表（`/events/:eventId`）の読み込み。募集と、申込の並び。 */
export async function eventLoader({ params, request }: LoaderFunctionArgs) {
  return readEvent(params["eventId"] ?? "", request.signal, []);
}

export async function readEvent(eventId: string, signal: AbortSignal, cursors: number[]) {
  const options = { params: { path: { eventId } }, signal };
  const [event, roster] = await Promise.all([
    call(api.GET("/api/events/{eventId}", options)),
    call(
      api.GET("/api/events/{eventId}/roster", {
        params: { path: { eventId }, query: { after: cursors.at(-1) } },
        signal,
      }),
    ),
  ]);
  return { event, roster, cursors };
}

export function manageLoader({ params, request }: LoaderFunctionArgs) {
  return call(
    api.GET("/api/manage/{organizerToken}", {
      params: { path: { organizerToken: params["organizerToken"] ?? "" } },
      signal: request.signal,
    }),
  );
}

export async function manageAction({ params, request }: ActionFunctionArgs) {
  const organizerToken = params["organizerToken"] ?? "";
  const options = { params: { path: { organizerToken } }, signal: request.signal };
  const form = await request.formData();
  try {
    switch (form.get("intent")) {
      case "close":
        await call(api.PUT("/api/manage/{organizerToken}/closure", options));
        break;
      case "edit":
        await call(api.PUT("/api/manage/{organizerToken}", { ...options, body: eventDetails(form) }));
        break;
      default:
        throw new Response(null, { status: 400 });
    }
    return replace(generatePath(PATHS.manage, { organizerToken }));
  } catch (error) {
    return formFailure(error, eventFields);
  }
}
