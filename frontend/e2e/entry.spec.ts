import { expect, test, type Browser, type Page } from "@playwright/test";
import { mobile } from "./mobile.ts";

/** 定員 1 人の募集を作り、参加表のリンクを返す。 */
async function createEvent(page: Page): Promise<string> {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "募集を作る" })).toBeFocused();
  await page.getByLabel("題").fill("フットサル");
  await page.getByLabel("日時").fill("2026-12-05T14:00");
  await page.getByLabel("場所").fill("市民体育館");
  await page.getByLabel("定員").fill("1");
  await page.getByRole("button", { name: "作る" }).click();
  await page.getByRole("link", { name: "参加表を開く" }).click();
  await expect(page).toHaveURL(/\/events\/[A-Za-z0-9_-]{22}$/);
  return page.url();
}

/** 別の参加者（別のブラウザ）として参加表を開く。 */
async function participant(browser: Browser, link: string): Promise<Page> {
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  await page.goto(link);
  return page;
}

test("定員を超えた申込はキャンセル待ちになり、参加確定の人が辞退すると繰り上がる", async ({ page, browser }) => {
  const link = await createEvent(page);

  // 1 人目は参加確定。本人用のページへ移り、取り消しリンクが出る。
  const first = await participant(browser, link);
  await first.getByLabel("表示名").fill("あおい");
  await first.getByRole("button", { name: "申し込む" }).click();
  await expect(first).toHaveURL(/\/entries\/[A-Za-z0-9_-]{22}$/);
  await expect(first.getByRole("heading", { level: 1 })).toHaveText("参加確定");
  await expect(first).toHaveTitle("自分の申込 | teiin");
  await expect(first.getByRole("heading", { level: 1 })).toBeFocused();
  expect(await first.getByRole("textbox", { name: "本人用の取り消しリンク" }).inputValue()).toBe(first.url());

  // 2 人目が開くと満員で、押す前にキャンセル待ちだと分かる。申し込むと待ちの 1 番目。
  const second = await participant(browser, link);
  await expect(second.getByRole("meter", { name: "参加確定" })).toHaveAttribute("aria-valuenow", "1");
  await second.getByLabel("表示名").fill("ぶんた");
  await second.getByRole("button", { name: "キャンセル待ち" }).click();
  await expect(second.getByRole("heading", { level: 1 })).toHaveText("キャンセル待ち1番目");

  const third = await participant(browser, link);
  await third.getByLabel("表示名").fill("ちなつ");
  await third.getByRole("button", { name: "キャンセル待ち" }).click();
  await expect(third.getByRole("heading", { level: 1 })).toHaveText("キャンセル待ち2番目");

  // 参加表には、参加確定とキャンセル待ちが申込順に並ぶ。
  await page.getByRole("button", { name: "最新に更新" }).click();
  await expect(page.getByRole("list", { name: "参加確定" }).getByRole("listitem")).toHaveText(["1あおい"]);
  await expect(page.getByRole("list", { name: "キャンセル待ち" }).getByRole("listitem")).toHaveText([
    "1ぶんた",
    "2ちなつ",
  ]);

  // 1 人目が参加表へ戻ると、自分の申込への入口がある。そこから辞退する（確かめてから送る）。
  await first.keyboard.press("Tab");
  await expect(first.getByRole("link", { name: "参加表: フットサル" })).toBeFocused();
  await first.keyboard.press("Enter");
  await expect(first.getByRole("heading", { name: "フットサル" })).toBeFocused();
  for (const control of [
    first.getByRole("textbox", { name: "募集リンク" }),
    first.getByRole("button", { name: "募集リンクをコピー" }),
    first.getByRole("link", { name: "自分の申込" }),
  ]) {
    await first.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await first.keyboard.press("Enter");
  await expect(first.getByRole("heading", { name: "参加確定" })).toBeFocused();
  const withdraw = first.getByRole("button", { name: "辞退する" });
  await withdraw.press("Enter");
  await expect(first.getByRole("form", { name: "辞退しますか？" })).toBeVisible();
  const cancel = first.getByRole("button", { name: "やめる" });
  await expect(cancel).toBeFocused();
  await first.keyboard.press("Enter");
  await expect(withdraw).toBeFocused();
  await first.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await first.keyboard.press("Tab");
  await expect(withdraw).toBeFocused();
  await first.keyboard.press("Enter");
  await expect(first.getByRole("heading", { name: "辞退しました" })).toBeFocused();

  await third.getByRole("button", { name: "最新に更新" }).click();
  await expect(third.getByRole("heading", { level: 1 })).toHaveText("キャンセル待ち1番目");
  await second.getByRole("button", { name: "最新に更新" }).click();
  await expect(second.getByRole("heading", { level: 1 })).toHaveText("参加確定");
  await page.getByRole("button", { name: "最新に更新" }).click();
  await expect(page.getByRole("list", { name: "参加確定" }).getByRole("listitem")).toHaveText(["1ぶんた"]);
  await second.getByRole("button", { name: "辞退する" }).click();
  await second.getByRole("button", { name: "辞退する" }).click();
  await expect(second.getByRole("heading", { name: "辞退しました" })).toBeVisible();
  await third.getByRole("button", { name: "最新に更新" }).click();
  await expect(third.getByRole("heading", { level: 1 })).toHaveText("参加確定");
  await third.context().close();

  await first.context().close();
  await second.context().close();
});

test("名簿を20人ずつ開き、境界の辞退後も同じページで人数と待ち順を更新する", async ({ page }) => {
  const eventResponse = await page.request.post("/api/events", {
    data: {
      requestId: crypto.randomUUID(),
      title: "練習会",
      startsAt: "2027-01-16T05:00:00Z",
      place: "広場",
      capacity: 20,
    },
  });
  expect(eventResponse.ok()).toBeTruthy();
  const { id } = (await eventResponse.json()) as { id: string };
  let boundary = "";
  for (let i = 1; i <= 23; i++) {
    const entry = await page.request.post(`/api/events/${id}/entries`, {
      data: { requestId: crypto.randomUUID(), name: "同名" },
    });
    expect(entry.ok()).toBeTruthy();
    if (i === 20) boundary = ((await entry.json()) as { token: string }).token;
  }

  await page.goto(`/events/${id}`);
  const rows = page.getByRole("listitem");
  const confirmed = page.getByRole("list", { name: "参加確定" }).getByRole("listitem");
  const waiting = page.getByRole("list", { name: "キャンセル待ち" }).getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await expect(confirmed.last()).toHaveText("20同名");
  await expect(page.getByRole("heading", { name: "キャンセル待ち 3 人" })).toBeVisible();
  const input = page.getByLabel("表示名");
  await input.fill("入力例");
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.getByRole("region", { name: "名簿" })).toBeFocused();
  await expect(rows).toHaveCount(3);
  await expect(waiting).toHaveText(["1同名", "2同名", "3同名"]);

  expect((await page.request.put(`/api/entries/${boundary}/withdrawal`)).ok()).toBeTruthy();
  await page.getByRole("button", { name: "最新に更新" }).click();
  await expect(confirmed).toHaveText(["20同名"]);
  await expect(waiting).toHaveText(["1同名", "2同名"]);
  await expect(page.getByRole("heading", { name: "キャンセル待ち 2 人" })).toBeVisible();
  await page.getByRole("button", { name: "前へ" }).click();
  await expect(confirmed).toHaveCount(20);
  await expect(waiting).toHaveCount(0);
  await expect(input).toHaveValue("入力例");
});

test("無い取り消しリンクは「見つかりません」", async ({ page }) => {
  await page.goto("/entries/no-such-entry");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("見つかりません");
});

test("申込に失敗しても参加表に残り、表示名を続けて入力できる", async ({ page }) => {
  await createEvent(page);
  let reads = 0;
  await page.route("**/api/**", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ status: 503 });
    reads++;
    return route.abort("internetdisconnected");
  });

  const name = page.getByLabel("表示名");
  const key = page.locator('input[name="requestId"]');
  const initialKey = await key.inputValue();
  await name.fill("あおい");
  await name.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveTitle("フットサルの参加表 | teiin");
  await expect(name).toBeFocused();
  await page.keyboard.type("2");
  await expect(name).toHaveValue("あおい2");
  await expect(key).toHaveValue(initialKey);
  expect(reads).toBe(0);
});

test("同じ端末で追加した二人のリンクを保ち、辞退した一人だけを参加表の入口から外す", async ({ page }) => {
  const link = await createEvent(page);
  await page.getByLabel("表示名").fill("あおい");
  await page.getByRole("button", { name: "申し込む" }).dblclick();
  await expect(page.getByRole("heading", { name: "参加確定" })).toBeVisible();
  const first = page.url();
  await page.goto(link);
  await page.reload();
  await expect(page.getByLabel("表示名")).toHaveCount(0);
  await page.getByRole("button", { name: "別の参加者を申し込む" }).click();
  await page.getByLabel("表示名").fill("ちなつ");
  await page.getByRole("button", { name: "キャンセル待ち" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("キャンセル待ち1番目");
  const second = page.url();
  await page.goto(link);
  const saved = page.getByRole("region", { name: "この端末の申込" });
  await expect(saved.getByRole("link")).toHaveCount(2);
  await saved.getByRole("link", { name: /あおい/ }).click();
  await expect(page).toHaveURL(first);
  await page.getByRole("button", { name: "辞退する" }).click();
  await page.getByRole("button", { name: "辞退する" }).click();
  await expect(page.getByRole("heading", { name: "辞退しました" })).toBeVisible();
  await page.goto(link);
  await expect(saved.getByRole("link")).toHaveCount(1);
  await saved.getByRole("link").click();
  await expect(page).toHaveURL(second);
  await expect(page.getByRole("heading", { name: "参加確定" })).toBeVisible();
});

test("タブ復帰時の更新に失敗しても、参加表で入力と焦点を保持して再試行できる", async ({ page }) => {
  await createEvent(page);
  const input = page.getByLabel("表示名");
  await input.fill("入力例");
  await page.route("**/api/events/**", (route) => route.abort("internetdisconnected"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("alert")).toHaveText("つながりません");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("入力例");
  await page.unrouteAll();
  await page.getByRole("button", { name: "最新に更新" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(input).toHaveValue("入力例");
});
