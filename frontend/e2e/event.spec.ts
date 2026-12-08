import { expect, test } from "@playwright/test";

test("幹事が募集を作ると参加表へ移り、そのリンクを別の人が開いても同じ参加表が見える", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("募集を作る | teiin");
  await expect(page.getByRole("heading", { name: "募集を作る", level: 1 })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("題")).toBeFocused();
  await page.getByLabel("題").fill("フットサル");
  await page.getByLabel("日時").fill("2026-12-05T14:00");
  await page.getByLabel("場所").fill("市民体育館");
  await page.getByLabel("定員").fill("8");
  await page.getByRole("button", { name: "作る" }).click();

  await expect(page).toHaveURL(/\/events\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("フットサル");
  await expect(page).toHaveTitle("フットサルの参加表 | teiin");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.keyboard.press("Tab");
  const eventLink = page.getByRole("textbox", { name: "募集リンク" });
  await expect(eventLink).toBeFocused();
  await expect(page.getByText("12/5(土) 14:00")).toBeVisible();
  await expect(page.getByRole("meter", { name: "参加確定" })).toHaveAttribute("aria-valuemax", "8");

  const link = await eventLink.inputValue();
  expect(link).toBe(page.url());

  // 戻っても作る画面には戻らない（作り直しを防ぐ）。
  await page.goBack();
  await expect(page).not.toHaveURL(/\/$/);

  // リンクを受け取った人（別のブラウザ）が開く。
  const other = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  const otherPage = await other.newPage();
  await otherPage.goto(link);
  await expect(otherPage.getByRole("heading", { level: 1 })).toHaveText("フットサル");
  await expect(otherPage.getByRole("heading", { level: 1 })).toBeFocused();
  await other.close();
});

test("無い募集のリンクは「見つかりません」", async ({ page }) => {
  await page.goto("/events/no-such-event");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("見つかりません");
});
