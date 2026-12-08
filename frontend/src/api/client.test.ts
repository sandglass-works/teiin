import createClient from "openapi-fetch";
import { describe, expect, it } from "vitest";
import { ApiError, ApiResponseError, call, type Problem } from "./client.ts";

/** 型つきで呼べることを確かめるための、小さな API の形。 */
interface TestPaths {
  "/api/things/{id}": {
    parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
      requestBody?: never;
      responses: {
        200: { headers: Record<string, unknown>; content: { "application/json": { name: string } } };
        404: { headers: Record<string, unknown>; content: { "application/problem+json": Problem } };
      };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}

const clientReturning = (respond: () => Response | Promise<Response>) =>
  createClient<TestPaths>({ baseUrl: "http://localhost", fetch: async () => respond() });

const getThing = (client: ReturnType<typeof clientReturning>) =>
  call(client.GET("/api/things/{id}", { params: { path: { id: "t1" } } }));

const problem: Problem = { type: "about:blank", title: "Not Found", status: 404 };

describe("call", () => {
  it("成功ならデータを返す", async () => {
    const thing = await getThing(clientReturning(() => Response.json({ name: "a" })));
    expect(thing.name).toBe("a");
  });

  it("ProblemDetail が返れば、状態コードと中身を持つ ApiError を投げる", async () => {
    const failing = clientReturning(
      () =>
        new Response(JSON.stringify(problem), { status: 404, headers: { "Content-Type": "application/problem+json" } }),
    );
    const error = await getThing(failing).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, problem });
  });

  it("type を省略した締切の応答からも失敗理由を読み取る", async () => {
    const closed = { status: 409, title: "Conflict", code: "event-closed" };
    const error = await getThing(clientReturning(() => Response.json(closed, { status: 409 }))).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ status: 409, problem: closed });
  });

  it("ProblemDetail でない失敗（API の手前の 502 など）も、状態コードを持つ ApiError にする", async () => {
    const failing = clientReturning(() => new Response("<html>Bad Gateway</html>", { status: 502 }));
    const error = await getThing(failing).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, problem: undefined });
  });

  it.each([
    ["HTML", new Response("<html>OK</html>")],
    ["途中で切れた JSON", new Response('{"name":', { headers: { "Content-Length": "8" } })],
    ["本文なし", new Response(null)],
    ["204", new Response(null, { status: 204 })],
    ["JSON の null", Response.json(null)],
  ])("本文必須の成功応答が %s なら応答形式エラーになる", async (_description, response) => {
    await expect(getThing(clientReturning(() => response))).rejects.toThrow(ApiResponseError);
  });

  it("API に届かなければ状態コード 0 の ApiError にする", async () => {
    const unreachable = clientReturning(() => Promise.reject(new TypeError("Failed to fetch")));
    const error = await getThing(unreachable).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0 });
  });

  it("取り消した呼び出しは ApiError にしない", async () => {
    const aborted = clientReturning(() => Promise.reject(new DOMException("aborted", "AbortError")));
    const error = await getThing(aborted).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});
