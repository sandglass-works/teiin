import { expect, test, type Browser, type Page } from "@playwright/test";

/** 定員 1 人の募集を作り、参加表のリンクを返す。 */
async function createEvent(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByLabel("題").fill("フットサル");
  await page.getByLabel("日時").fill("2026-12-05T14:00");
  await page.getByLabel("場所").fill("市民体育館");
  await page.getByLabel("定員").fill("1");
  await page.getByRole("button", { name: "作る" }).click();
  await expect(page).toHaveURL(/\/events\/[A-Za-z0-9_-]{22}$/);
  return page.url();
}

/** 別の参加者（別のブラウザ）として参加表を開く。 */
async function participant(browser: Browser, link: string): Promise<Page> {
  const context = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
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

  // 参加表には、参加確定とキャンセル待ちが申込順に並ぶ。
  await page.reload();
  await expect(page.getByRole("list", { name: "参加確定" }).getByRole("listitem")).toHaveText(["1あおい"]);
  await expect(page.getByRole("list", { name: "キャンセル待ち" }).getByRole("listitem")).toHaveText(["1ぶんた"]);

  // 1 人目が参加表へ戻ると、自分の申込への入口がある。そこから辞退する（確かめてから送る）。
  await first.keyboard.press("Tab");
  await expect(first.getByRole("link", { name: "参加表: フットサル" })).toBeFocused();
  await first.keyboard.press("Enter");
  await expect(first.getByRole("heading", { name: "フットサル" })).toBeFocused();
  for (const control of [
    first.getByRole("textbox", { name: "募集リンク" }),
    first.getByRole("button", { name: "募集リンクをコピー" }),
    first.getByRole("textbox", { name: "表示名" }),
    first.getByRole("button", { name: "キャンセル待ち" }),
    first.getByRole("link", { name: "自分の申込" }),
  ]) {
    await first.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await first.keyboard.press("Enter");
  await expect(first.getByRole("heading", { name: "参加確定" })).toBeFocused();
  await first.getByRole("button", { name: "辞退する" }).click();
  await expect(first.getByText("辞退しますか？")).toBeVisible();
  await first.getByRole("button", { name: "辞退する" }).click();
  await expect(first.getByRole("heading", { level: 1 })).toHaveText("辞退しました");

  // 2 人目は何もしなくても参加確定に繰り上がる。
  await second.reload();
  await expect(second.getByRole("heading", { level: 1 })).toHaveText("参加確定");
  await page.reload();
  await expect(page.getByRole("list", { name: "参加確定" }).getByRole("listitem")).toHaveText(["1ぶんた"]);
  await expect(page.getByRole("list", { name: "キャンセル待ち" })).toHaveCount(0);

  await first.context().close();
  await second.context().close();
});

test("無い取り消しリンクは「見つかりません」", async ({ page }) => {
  await page.goto("/entries/no-such-entry");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("見つかりません");
});

test("申込に失敗して参加表を再取得しても表示名を続けて入力できる", async ({ page }) => {
  const link = await createEvent(page);
  const eventApi = `**/api${new URL(link).pathname}`;
  await page.route(eventApi, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), title: "夕方の練習" } });
  });
  await page.route(`${eventApi}/entries`, (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 503 }) : route.continue(),
  );

  const name = page.getByLabel("表示名");
  await name.fill("あおい");
  await name.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveTitle("夕方の練習の参加表 | teiin");
  await expect(name).toBeFocused();
  await page.keyboard.type("2");
  await expect(name).toHaveValue("あおい2");
});
