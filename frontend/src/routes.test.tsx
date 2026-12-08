import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, generatePath, matchRoutes, RouterProvider, type RouteObject } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "./api/client.ts";
import ErrorPage from "./ErrorPage.tsx";
import Layout from "./Layout.tsx";
import CreateEventPage from "./pages/CreateEventPage.tsx";
import EntryPage from "./pages/EntryPage.tsx";
import EventPage from "./pages/EventPage.tsx";
import ManagePage from "./pages/ManagePage.tsx";
import { PATHS } from "./paths.ts";
import { routes } from "./routes.tsx";

afterEach(cleanup);

const open = (path: string, rs: RouteObject[] = routes) =>
  render(<RouterProvider router={createMemoryRouter(rs, { initialEntries: [path] })} />);

/** ページの読み込みが投げた失敗を、本物と同じ枠（Layout と ErrorPage）で見せる。 */
const failingAt = (error: unknown): RouteObject[] => [
  {
    Component: Layout,
    ErrorBoundary: ErrorPage,
    children: [
      {
        path: "/failing",
        loader: () => {
          throw error;
        },
        Component: () => null,
      },
    ],
  },
];

describe("URL の形", () => {
  it.each([
    [generatePath(PATHS.createEvent), CreateEventPage, {}],
    [generatePath(PATHS.event, { eventId: "ev1" }), EventPage, { eventId: "ev1" }],
    [generatePath(PATHS.manage, { organizerToken: "org1" }), ManagePage, { organizerToken: "org1" }],
    [generatePath(PATHS.entry, { entryToken: "ent1" }), EntryPage, { entryToken: "ent1" }],
  ])("%s を開くと、そのページに値が渡る", (path, page, params) => {
    const match = matchRoutes(routes, path)?.at(-1);
    expect(match?.route.Component).toBe(page);
    expect(match?.params).toEqual(params);
  });

  it("募集を作るページに用途を示す見出しを出す", () => {
    open("/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("募集を作る");
  });
});

describe("失敗の見せ方", () => {
  it("無いパスは「見つかりません」で、やり直しのボタンを出さない", () => {
    open("/no-such-page");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("見つかりません");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("API が 404 なら「見つかりません」", async () => {
    open("/failing", failingAt(new ApiError(404, undefined)));
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("見つかりません");
  });

  it("API に届かなければ「つながりません」で、やり直せる", async () => {
    open("/failing", failingAt(new ApiError(0, undefined)));
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("つながりません");
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeDefined();
  });

  it("API の 5xx は「うまくいきませんでした」で、やり直せる", async () => {
    open("/failing", failingAt(new ApiError(500, undefined)));
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("うまくいきませんでした");
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeDefined();
  });
});
