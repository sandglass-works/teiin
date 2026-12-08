import { expect, test } from "@playwright/test";
import { mobile } from "./mobile.ts";

test("幹事用リンクを保管して再訪し、募集を編集して締める", async ({ page, browser, context }) => {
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
  await expect(page).toHaveTitle("幹事用の募集管理 | teiin");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByText("募集中", { exact: true })).toBeVisible();

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const copy = async (label: string) => {
    const field = page.getByRole("textbox", { name: label, exact: true });
    await page.getByRole("button", { name: label + "をコピー" }).click();
    const link = await field.inputValue();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    return link;
  };
  const manageLink = await copy("幹事用リンク");
  const publicLink = await copy("募集リンク");
  expect(manageLink).toBe(page.url());
  expect(publicLink).toMatch(/\/events\/[A-Za-z0-9_-]{22}$/);

  const other = await browser.newContext(mobile);
  const participant = await other.newPage();
  await participant.goto(publicLink);
  await expect(participant).toHaveTitle("フットサルの参加表 | teiin");
  await expect(participant.getByRole("heading", { level: 1 })).toBeFocused();
  await participant.keyboard.press("Tab");
  await expect(participant.getByRole("textbox", { name: "募集リンク" })).toBeFocused();
  await expect(participant.getByLabel("幹事用リンク")).toHaveCount(0);
  await expect(participant.getByText("募集を編集")).toHaveCount(0);
  expect(await participant.content()).not.toContain(new URL(manageLink).pathname.split("/").pop());

  // 作成フォームは履歴から置き換えられ、戻っても再送しない。
  await page.getByRole("link", { name: "参加表を開く" }).click();
  await expect(page).toHaveURL(publicLink);
  await page.goBack();
  await expect(page).toHaveURL(manageLink);

  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto(manageLink);
  await page.getByRole("link", { name: "募集を編集" }).click();
  await expect(page.getByLabel("日時")).toHaveValue("2026-12-05T14:00");
  await page.getByLabel("題").fill("練習会");
  await page.getByLabel("日時").fill("2026-12-06T08:00");
  await page.getByLabel("場所").fill("運動公園");
  await page.getByLabel("定員").fill("2");
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.getByRole("heading", { name: "練習会" })).toBeVisible();

  const close = page.getByRole("button", { name: "募集を締める" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await close.click();
  await expect(page.getByText("募集中", { exact: true })).toBeVisible();
  await participant.reload();
  await expect(participant.getByRole("heading", { level: 1 })).toHaveText("練習会");
  await expect(participant.getByText("12/6(日) 08:00")).toBeVisible();
  await expect(participant.getByText("運動公園")).toBeVisible();
  await expect(participant.getByRole("meter")).toHaveAttribute("aria-valuemax", "2");
  await participant.getByLabel("表示名").fill("あおい");

  page.once("dialog", (dialog) => dialog.accept());
  await close.click();
  await expect(page.getByText("締切済み")).toBeVisible();
  await page.reload();
  await expect(close).toHaveCount(0);
  // 開いたままの参加表から申し込んでも API が締切を守り、画面にも反映される。
  await participant.getByRole("button", { name: "申し込む" }).click();
  await expect(participant.getByText("締切済み")).toBeVisible();
  await expect(participant.getByLabel("表示名")).toHaveCount(0);
  await expect(participant.getByRole("meter")).toHaveAttribute("aria-valuenow", "0");
  await other.close();
});

test("無い募集のリンクは「見つかりません」", async ({ page }) => {
  await page.goto("/events/no-such-event");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("見つかりません");
});
