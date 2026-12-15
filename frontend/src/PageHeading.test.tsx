import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import PageHeading from "./PageHeading.tsx";

afterEach(cleanup);

it("ページ到着時に見出しへ移り、直後に選んだ表示名欄からフォーカスを奪わない", () => {
  const order: EventTarget[] = [];
  render(
    <MemoryRouter>
      <main onFocus={(event) => order.push(event.target)}>
        <PageHeading title="参加表" className="" />
        {/* 表示直後に入力欄へ移る操作を、タイマーに頼らず再現する。 */}
        <input aria-label="表示名" autoFocus />
      </main>
    </MemoryRouter>,
  );

  const input = screen.getByRole("textbox", { name: "表示名" });
  expect(document.activeElement).toBe(input);
  expect(order).toEqual([screen.getByRole("heading", { level: 1 }), input]);
});
