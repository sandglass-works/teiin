import createClient, { type ClientOptions } from "openapi-fetch";
import type { components, paths } from "./schema";

/** API のエラーの形（RFC 9457）。API はエラーをすべてこれで返す。 */
export type Problem = components["schemas"]["ProblemDetail"];

/**
 * API の呼び出しが失敗したこと。`status` は API が返した状態コードで、API に届かなかったときは 0。
 * 画面はこれを投げ、ルートのエラー表示（`ErrorPage`）か、その場のフォームが受け取る。
 */
export class ApiError extends Error {
  readonly status: number;
  readonly problem: Problem | undefined;

  constructor(status: number, problem: Problem | undefined, options?: ErrorOptions) {
    super(problem?.title ?? (status === 0 ? "API に届かなかった" : `API が ${status} を返した`), options);
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
  }
}

/** HTTP の成功応答から、必要な JSON 本文を読み取れなかった。 */
export class ApiResponseError extends Error {}

/** 型つきの API の呼び口を作る。同じオリジンの `/api` を呼ぶ（dev は Vite が、一式は nginx が API へ渡す）。 */
export const createApi = (options?: ClientOptions) => createClient<paths>(options);

export const api = createApi();

/**
 * `api.GET(...)` などの結果からデータを取り出す。通信・HTTP・応答形式の失敗を区別する。
 *
 *   const event = await call(api.GET("/api/events/{eventId}", { params: { path: { eventId } }, signal }));
 */
export async function call<D, E>(request: Promise<{ data?: D; error?: E; response: Response }>): Promise<D> {
  let result: { data?: D; error?: E; response: Response };
  try {
    result = await request;
  } catch (cause) {
    // 画面を離れて取り消した呼び出しは、失敗として見せない（React Router が捨てる）。
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    if (cause instanceof SyntaxError) throw new ApiResponseError("API の応答を読み取れません", { cause });
    throw new ApiError(0, undefined, { cause });
  }
  if (!result.response.ok) throw new ApiError(result.response.status, asProblem(result.error));
  if (result.data == null) throw new ApiResponseError("API の応答に必要な本文がありません");
  return result.data;
}

/** ProblemDetail の形をしていれば取り出す（API の手前で落ちたとき、本文は HTML や空になる）。 */
function asProblem(body: unknown): Problem | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { status, title, type } = body as Partial<Record<keyof Problem, unknown>>;
  if (typeof status !== "number" || typeof title !== "string" || (type !== undefined && typeof type !== "string"))
    return undefined;
  return body as Problem;
}
