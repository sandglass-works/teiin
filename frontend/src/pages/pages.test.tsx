import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../routes.tsx";

/** 画面が API へ送るものを受け、決めた応答を返す。 */
const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn<(request: Request) => Promise<Response>>() }));

vi.mock("../api/client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client.ts")>();
  // jsdom では相対の URL で Request を作れないので、オリジンだけ足す。
  return { ...actual, api: actual.createApi({ baseUrl: "http://localhost", fetch: (r) => fetchMock(r) }) };
});

const EVENT = {
  id: "abcdefghijklmnopqrstuv",
  title: "フットサル",
  startsAt: "2026-12-05T05:00:00Z",
  place: "市民体育館",
  capacity: 8,
  closed: false,
};

const createdPage = {
  "POST /api/events": () => Response.json({ ...EVENT, organizerToken: "organizer-example" }, { status: 201 }),
  "GET /api/manage/organizer-example": () => Response.json(EVENT),
};

const ROSTER = {
  confirmedCount: 2,
  waitlistedCount: 0,
  hasNext: false,
  entries: [
    { seq: 1, rank: 1, name: "あおい" },
    { seq: 2, rank: 2, name: "ぶんた" },
  ],
};

const ENTRY = {
  token: "ABCDEFGHIJKLMNOPQRSTUV",
  eventId: EVENT.id,
  name: "ちなつ",
  status: "CONFIRMED",
  waitingNumber: 0,
};

/** パスとメソッドで応答を出し分ける（`"GET /api/events/x"` → 応答を作る関数）。無い組は 404。 */
const serve = (table: Record<string, () => Response>) => {
  fetchMock.mockImplementation(async (request) => {
    const make = table[`${request.method} ${new URL(request.url).pathname}`];
    return make === undefined ? problem(404) : make();
  });
};

/** 参加表を開くときの 2 つの読み込み。 */
const eventPage = (roster = ROSTER, event = EVENT) => ({
  [`GET /api/events/${event.id}`]: () => Response.json(event),
  [`GET /api/events/${event.id}/roster`]: () => Response.json(roster),
});

const sent = (method: string, path: string) =>
  fetchMock.mock.calls.map(([r]) => r).filter((r) => r.method === method && new URL(r.url).pathname === path);

const problem = (status: number) =>
  new Response(JSON.stringify({ type: "about:blank", title: "x", status }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });

const open = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
};

// 戻り値を返すと、vitest はそれを後片づけとして呼ぶ（mockReset は mock 自身を返す）。
beforeEach(() => {
  fetchMock.mockReset();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("募集を作る", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText("題"), { target: { value: "フットサル" } });
    fireEvent.change(screen.getByLabelText("日時（日本時間）"), { target: { value: "2026-12-05T14:00" } });
    fireEvent.change(screen.getByLabelText("場所"), { target: { value: "市民体育館" } });
    fireEvent.change(screen.getByLabelText("定員（人）"), { target: { value: "8" } });
  };

  it("題・日時（日本時間）・場所・定員を送り、作れたら幹事用画面へ移る", async () => {
    serve(createdPage);
    const router = open("/");
    fill();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));

    expect(await screen.findByRole("heading", { level: 1, name: "幹事用の募集管理" })).toBeDefined();
    expect(router.state.location.pathname).toBe("/manage/organizer-example");
    // 作る画面へ戻れないよう、履歴を置き換えている。
    expect(router.state.historyAction).toBe("REPLACE");

    const sent = fetchMock.mock.calls[0]?.[0];
    expect(sent?.method).toBe("POST");
    expect(new URL(sent?.url ?? "").pathname).toBe("/api/events");
    const body = (await sent?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      title: "フットサル",
      startsAt: "2026-12-05T05:00:00.000Z",
      place: "市民体育館",
      capacity: 8,
    });
    expect(body["requestId"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("題と場所は前後の空白を除いて100文字までを送り、補助平面の文字も1文字に数える", async () => {
    serve(createdPage);
    open("/");
    fill();
    const limit = "𠮷".repeat(100);
    for (const label of ["題", "場所"]) {
      const input = screen.getByLabelText<HTMLInputElement>(label);
      for (const value of [limit + "あ", "　 ", "あ\u0000い"]) {
        fireEvent.change(input, { target: { value } });
        expect(input.checkValidity()).toBe(false);
      }
      fireEvent.change(input, { target: { value: "　" + limit + " " } });
      expect(input.checkValidity()).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    await screen.findByRole("heading", { level: 2, name: EVENT.title });
    expect(await sent("POST", "/api/events")[0]?.json()).toMatchObject({ title: limit, place: limit });
  });

  it("送っている間はボタンを押せない", async () => {
    let respond: (r: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise((resolve) => (respond = resolve)));
    open("/");
    fill();
    const button = screen.getByRole("button", { name: "作る" });
    fireEvent.click(button);
    await vi.waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true));
    await act(async () => respond(problem(500)));
  });

  it("API に届かなければ入力を残したまま「つながりません」を出し、同じ送信の値で送り直す", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    open("/");
    fill();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));

    expect((await screen.findByRole("alert")).textContent).toBe("つながりません");
    expect((screen.getByLabelText("題") as HTMLInputElement).value).toBe("フットサル");

    serve(createdPage);
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    await screen.findByRole("heading", { level: 1, name: "幹事用の募集管理" });

    const [first, second] = await Promise.all(
      fetchMock.mock.calls
        .slice(0, 2)
        .map(async ([r]) => ((await r.clone().json()) as { requestId: string }).requestId),
    );
    expect(second).toBe(first);
  });

  it("API の400で場所を指し示し、入力値を残して修正できる", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ type: "about:blank", title: "Bad Request", status: 400, fields: ["place"] }, { status: 400 }),
    );
    open("/");
    fill();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    const input = screen.getByLabelText<HTMLInputElement>("場所");
    await vi.waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(input);
    expect(document.getElementById(input.getAttribute("aria-describedby")!)?.textContent).toContain("100文字");
    expect(input.value).toBe("市民体育館");
    fireEvent.change(input, { target: { value: "広場" } });
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("API が 5xx なら「うまくいきませんでした」をその場に出す", async () => {
    fetchMock.mockResolvedValueOnce(problem(500));
    open("/");
    fill();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect((await screen.findByRole("alert")).textContent).toBe("うまくいきませんでした");
  });
});

describe("幹事用リンク", () => {
  it("無効な幹事用リンクは「見つかりません」と表示する", async () => {
    serve({});
    open("/manage/absent");
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("見つかりません");
  });

  it("通信が切れたときは読み込みをやり直せる", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    open("/manage/example");
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("つながりません");
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeDefined();
  });
});

describe("参加表", () => {
  it("締切済みでもこの端末の本人用リンクから申込を開ける", async () => {
    localStorage.setItem(`teiin:entry:${EVENT.id}`, ENTRY.token);
    serve(eventPage(ROSTER, { ...EVENT, closed: true }));
    open(`/events/${EVENT.id}`);
    expect(await screen.findByText("締切済み")).toBeDefined();
    expect(screen.getByRole("link", { name: "自分の申込" }).getAttribute("href")).toBe(`/entries/${ENTRY.token}`);
    expect(screen.queryByRole("button", { name: "別の参加者を申し込む" })).toBeNull();
    expect(screen.queryByLabelText("表示名")).toBeNull();
  });

  it("募集の中身を日本時間で出し、誰も申し込んでいなければ枠は空", async () => {
    serve(eventPage({ ...ROSTER, confirmedCount: 0, entries: [] }));
    open(`/events/${EVENT.id}`);

    expect(await screen.findByRole("heading", { level: 1, name: "フットサル" })).toBeDefined();
    expect(screen.getByText("12/5(土) 14:00")).toBeDefined();
    expect(screen.getByText("市民体育館")).toBeDefined();
    const meter = screen.getByRole("meter", { name: "参加確定" });
    expect(meter.getAttribute("aria-valuenow")).toBe("0");
    expect(meter.getAttribute("aria-valuemax")).toBe("8");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("参加確定を申込順に並べ、参加者数/定員を出す。満員でなければ「申し込む」", async () => {
    serve(eventPage());
    open(`/events/${EVENT.id}`);

    const list = await screen.findByRole("list", { name: "参加確定" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["1あおい", "2ぶんた"]);
    expect(screen.getByRole("meter", { name: "参加確定" }).getAttribute("aria-valuenow")).toBe("2");
    expect(screen.queryByRole("list", { name: "キャンセル待ち" })).toBeNull();
    const seats = screen.getByRole("region", { name: "参加枠" });
    expect(within(seats).getByRole("button", { name: "申し込む" })).toBeDefined();
  });

  it("定員を超えた申込はキャンセル待ちに待ちの番号つきで並び、ボタンは「キャンセル待ち」になる", async () => {
    serve(
      eventPage(
        {
          ...ROSTER,
          confirmedCount: 1,
          waitlistedCount: 2,
          entries: [...ROSTER.entries, { seq: 3, rank: 3, name: "ちなつ" }],
        },
        { ...EVENT, capacity: 1 },
      ),
    );
    open(`/events/${EVENT.id}`);

    const waiting = await screen.findByRole("list", { name: "キャンセル待ち" });
    expect(
      within(waiting)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["1ぶんた", "2ちなつ"]);
    const meter = screen.getByRole("meter", { name: "参加確定" });
    expect(meter.getAttribute("aria-valuenow")).toBe("1");
    expect(meter.getAttribute("aria-valuemax")).toBe("1");
    expect(screen.getByRole("button", { name: "キャンセル待ち" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "申し込む" })).toBeNull();
  });

  it("参加表のリンクを写せて、写せたら見た目が変わる", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    serve(eventPage());
    open(`/events/${EVENT.id}`);

    const link = `${window.location.origin}/events/${EVENT.id}`;
    expect((await screen.findByLabelText<HTMLInputElement>("募集リンク")).value).toBe(link);
    fireEvent.click(screen.getByRole("button", { name: "募集リンクをコピー" }));
    expect(await screen.findByText("コピーしました")).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it.each([
    ["コピー機能が無い", undefined],
    [
      "コピーが拒否された",
      {
        writeText: async () => {
          throw new Error("denied");
        },
      },
    ],
  ])("%sときはリンクを選択し、手動でコピーできると伝える", async (_reason, clipboard) => {
    vi.stubGlobal("navigator", { ...navigator, clipboard });
    serve(eventPage());
    open(`/events/${EVENT.id}`);

    const input = await screen.findByRole<HTMLInputElement>("textbox", { name: /リンク/ });
    fireEvent.click(screen.getByRole("button", { name: /コピー/ }));
    expect(await screen.findByText("選択したリンクをコピーしてください")).toBeDefined();
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });

  it("同じ参加表を再取得して題が変わっても、表示名の入力を続けられる", async () => {
    serve(eventPage());
    const router = open(`/events/${EVENT.id}`);
    const name = await screen.findByLabelText("表示名");
    name.focus();
    serve(eventPage(ROSTER, { ...EVENT, title: "夕方の練習" }));
    await act(() => router.revalidate());
    expect(document.title).toBe("夕方の練習の参加表 | teiin");
    expect(document.activeElement).toBe(name);
  });

  it("同名の別の募集へ移ると見出しに着く", async () => {
    const other = { ...EVENT, id: "other-event" };
    serve({ ...eventPage(), ...eventPage(ROSTER, other) });
    const router = open(`/events/${EVENT.id}`);
    const name = await screen.findByLabelText("表示名");
    name.focus();

    await act(() => router.navigate(`/events/${other.id}`));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: EVENT.title }));
  });

  it("無い募集は「見つかりません」", async () => {
    serve({});
    open("/events/no-such-event");
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("見つかりません");
  });
});

describe("申し込む", () => {
  const entryPath = `/api/events/${EVENT.id}/entries`;
  const entered = {
    ...eventPage(),
    [`POST ${entryPath}`]: () => Response.json(ENTRY, { status: 201 }),
    [`GET /api/entries/${ENTRY.token}/view`]: () => Response.json({ entry: ENTRY, event: EVENT }),
  };

  it("表示名を送り、受けられたら本人用のページへ移る。参加表へ戻ると自分の申込への入口がある", async () => {
    serve(entered);
    const router = open(`/events/${EVENT.id}`);
    expect(await screen.findByRole("button", { name: "申し込む" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "自分の申込" })).toBeNull();

    fireEvent.change(screen.getByLabelText("表示名"), { target: { value: "ちなつ" } });
    fireEvent.click(screen.getByRole("button", { name: "申し込む" }));

    expect(await screen.findByRole("heading", { level: 1, name: "参加確定" })).toBeDefined();
    expect(router.state.location.pathname).toBe(`/entries/${ENTRY.token}`);
    const body = (await sent("POST", entryPath)[0]?.json()) as Record<string, unknown>;
    expect(body["name"]).toBe("ちなつ");
    expect(body["requestId"]).toMatch(/^[0-9a-f-]{36}$/);

    await act(() => router.navigate(-1));
    const mine = await screen.findByRole("link", { name: "自分の申込" });
    expect(mine.getAttribute("href")).toBe(`/entries/${ENTRY.token}`);
  });

  it("旧版の本人用リンクを残したまま別の参加者を追加できる", async () => {
    const legacy = "legacy-token";
    localStorage.setItem(`teiin:entry:${EVENT.id}`, legacy);
    serve(entered);
    const router = open(`/events/${EVENT.id}`);
    const first = await screen.findByRole("link", { name: "自分の申込" });
    expect(first.getAttribute("href")).toBe(`/entries/${legacy}`);
    expect(screen.queryByLabelText("表示名")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "別の参加者を申し込む" }));
    fireEvent.change(screen.getByLabelText("表示名"), { target: { value: ENTRY.name } });
    fireEvent.click(screen.getByRole("button", { name: "申し込む" }));
    await screen.findByRole("heading", { name: "参加確定" });
    await act(() => router.navigate(-1));
    await screen.findByRole("button", { name: "別の参加者を申し込む" });
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(
      expect.arrayContaining([`/entries/${legacy}`, `/entries/${ENTRY.token}`]),
    );
    expect(screen.queryByLabelText("表示名")).toBeNull();
  });

  it("端末に保存できなくても本人用リンクを取得できる", async () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("保存不可");
      },
      setItem() {
        throw new Error("保存不可");
      },
    });
    serve(entered);
    open(`/events/${EVENT.id}`);
    fireEvent.change(await screen.findByLabelText("表示名"), { target: { value: ENTRY.name } });
    fireEvent.click(screen.getByRole("button", { name: "申し込む" }));
    expect((await screen.findByLabelText<HTMLInputElement>("本人用の取り消しリンク")).value).toContain(ENTRY.token);
  });

  it("表示名は前後の空白を除いて30文字までを送る", async () => {
    serve(entered);
    open(`/events/${EVENT.id}`);
    const input = await screen.findByLabelText<HTMLInputElement>("表示名");
    const limit = "𠮷".repeat(30);
    for (const value of [limit + "あ", "　 ", "あ\u0000い"]) {
      fireEvent.change(input, { target: { value } });
      expect(input.checkValidity()).toBe(false);
    }
    fireEvent.change(input, { target: { value: " " + limit + "　" } });
    expect(input.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "申し込む" }));
    await screen.findByRole("heading", { level: 1, name: "参加確定" });
    expect(await sent("POST", entryPath)[0]?.json()).toMatchObject({ name: limit });
  });

  it("送っている間はボタンを押せない", async () => {
    let respond: (r: Response) => void = () => {};
    serve(eventPage());
    open(`/events/${EVENT.id}`);
    const button = await screen.findByRole<HTMLButtonElement>("button", { name: "申し込む" });
    fetchMock.mockImplementation(() => new Promise((resolve) => (respond = resolve)));
    fireEvent.change(screen.getByLabelText("表示名"), { target: { value: "ちなつ" } });
    fireEvent.click(button);
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    await act(async () => respond(problem(500)));
  });

  it("応答を失っても入力と名簿が残り、再送で同じ申込の本人用リンクを取得する", async () => {
    serve(eventPage());
    const router = open(`/events/${EVENT.id}`);
    const input = await screen.findByLabelText<HTMLInputElement>("表示名");
    fireEvent.change(input, { target: { value: ENTRY.name } });
    input.focus();
    let saved: { requestId: string; name: string } | undefined;
    fetchMock.mockImplementation(async (request) => {
      if (request.method === "POST") saved = (await request.json()) as typeof saved;
      throw new TypeError("Failed to fetch");
    });
    fireEvent.submit(input.form!);

    expect((await screen.findByRole("alert")).textContent).toBe("つながりません");
    expect(screen.getByLabelText("表示名")).toBe(input);
    expect(input.value).toBe(ENTRY.name);
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("2");
    expect(sent("GET", `/api/events/${EVENT.id}/roster`)).toHaveLength(1);

    expect(saved).toMatchObject({ name: ENTRY.name, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    serve(entered);
    fireEvent.click(screen.getByRole("button", { name: "申し込む" }));
    await screen.findByRole("heading", { level: 1, name: "参加確定" });
    expect(router.state.location.pathname).toBe(`/entries/${ENTRY.token}`);
    const posts = sent("POST", entryPath);
    expect(posts).toHaveLength(2);
    expect(await posts[1]?.json()).toEqual(saved);
  });
});

describe("自分の申込", () => {
  const withdrawalPath = `/api/entries/${ENTRY.token}/withdrawal`;
  const entryPage = (entry: Record<string, unknown> = ENTRY) => ({
    [`GET /api/entries/${ENTRY.token}/view`]: () => Response.json({ entry: entry, event: EVENT }),
    ...eventPage(),
  });

  it("参加確定なら状態・表示名・募集・取り消しリンクを出す", async () => {
    serve(entryPage());
    open(`/entries/${ENTRY.token}`);

    expect(await screen.findByRole("heading", { level: 1, name: "参加確定" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("ちなつ")).toBeDefined();
    expect(screen.getByText("12/5(土) 14:00")).toBeDefined();
    expect(screen.getByRole("link", { name: /参加表:\s*フットサル.*市民体育館/ }).getAttribute("href")).toBe(
      `/events/${EVENT.id}`,
    );
    const privateLink = screen.getByRole<HTMLInputElement>("textbox", {
      name: "本人用の取り消しリンク",
      description: "他の人には共有しないでください。",
    });
    expect(privateLink.value).toBe(`${window.location.origin}/entries/${ENTRY.token}`);
  });

  it("キャンセル待ちなら待ちの番号を出す", async () => {
    serve(entryPage({ ...ENTRY, status: "WAITLISTED", waitingNumber: 3 }));
    open(`/entries/${ENTRY.token}`);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("キャンセル待ち3番目");
  });

  it("再取得で参加確定に繰り上がっても参加表のリンクにフォーカスが残る", async () => {
    serve(entryPage({ ...ENTRY, status: "WAITLISTED", waitingNumber: 1 }));
    open(`/entries/${ENTRY.token}`);
    const link = await screen.findByRole("link", { name: /参加表:\s*フットサル.*市民体育館/ });
    link.focus();

    serve(entryPage(ENTRY));
    fireEvent.click(screen.getByRole("button", { name: "最新に更新" }));
    expect(await screen.findByRole("heading", { name: "参加確定" })).toBeDefined();
    expect(document.activeElement).toBe(link);
  });

  it("辞退は確かめてから送り、済んだら「辞退しました」になって入口と辞退のボタンが消える", async () => {
    let current: Record<string, unknown> = ENTRY;
    const withdrawn = { ...ENTRY, status: "WITHDRAWN" };
    serve({
      ...eventPage(),
      [`GET /api/entries/${ENTRY.token}/view`]: () => Response.json({ entry: current, event: EVENT }),
      [`PUT ${withdrawalPath}`]: () => {
        current = withdrawn;
        return Response.json(withdrawn);
      },
    });
    localStorage.setItem(`teiin:entry:${EVENT.id}`, ENTRY.token);
    open(`/entries/${ENTRY.token}`);

    fireEvent.click(await screen.findByRole("button", { name: "辞退する" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "やめる" }));
    // 1 回目では送らない。
    expect(screen.getByText("辞退しますか？")).toBeDefined();
    expect(sent("PUT", withdrawalPath)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "辞退する" }));
    expect(await screen.findByRole("heading", { level: 1, name: "辞退しました" })).toBeDefined();
    expect(sent("PUT", withdrawalPath)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "辞退する" })).toBeNull();
    expect(screen.queryByLabelText("本人用の取り消しリンク")).toBeNull();
    expect(localStorage.getItem(`teiin:entry:${EVENT.id}`)).toBeNull();
  });

  it("「やめる」を押すと送らずに戻る", async () => {
    serve(entryPage());
    open(`/entries/${ENTRY.token}`);
    fireEvent.click(await screen.findByRole("button", { name: "辞退する" }));
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByText("辞退しますか？")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "辞退する" }));
    expect(sent("PUT", withdrawalPath)).toHaveLength(0);
  });

  it("辞退の応答を失っても確認画面が残り、同じ辞退を再送すると最新の状態を表示する", async () => {
    serve(entryPage());
    open(`/entries/${ENTRY.token}`);
    fireEvent.click(await screen.findByRole("button", { name: "辞退する" }));
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByRole("button", { name: "辞退する" }));

    expect((await screen.findByRole("alert")).textContent).toBe("つながりません");
    expect(screen.getByText("辞退しますか？")).toBeDefined();
    expect(sent("GET", `/api/entries/${ENTRY.token}/view`)).toHaveLength(1);

    const withdrawn = { ...ENTRY, status: "WITHDRAWN" };
    serve({ ...entryPage(withdrawn), [`PUT ${withdrawalPath}`]: () => Response.json(withdrawn) });
    fireEvent.click(screen.getByRole("button", { name: "辞退する" }));
    await screen.findByRole("heading", { level: 1, name: "辞退しました" });
    expect(sent("PUT", withdrawalPath)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "辞退する" })).toBeNull();
  });

  it("無い取り消しリンクは「見つかりません」", async () => {
    serve({});
    open("/entries/no-such-entry");
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("見つかりません");
  });
});
