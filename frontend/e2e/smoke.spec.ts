import { expect, test } from "@playwright/test";

test("画面が開き、同じオリジンの /api に届く", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("募集を作る");

  // 画面のオリジンから呼ぶ（dev は Vite が、一式は nginx が API へ渡す）。
  const spec = await page.evaluate(async () => {
    const response = await fetch("/api/openapi.json");
    return { ok: response.ok, body: (await response.json()) as { info?: { title?: string } } };
  });
  expect(spec.ok).toBe(true);
  expect(spec.body.info?.title).toBe("teiin");
});

test("API のエラーは ProblemDetail で返る", async ({ page }) => {
  await page.goto("/");
  const problem = await page.evaluate(async () => {
    const response = await fetch("/api/no-such-path");
    return { status: response.status, type: response.headers.get("Content-Type"), body: await response.json() };
  });
  expect(problem.status).toBe(404);
  expect(problem.type).toContain("application/problem+json");
  expect(problem.body).toMatchObject({ status: 404 });
});

test("無いページは「見つかりません」", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page).toHaveTitle("見つかりません | teiin");
  await expect(page.getByRole("heading", { level: 1, name: "見つかりません" })).toBeFocused();
});

test("幹事用リンクを開くと募集管理の見出しに着く", async ({ page }) => {
  await page.goto("/manage/test-organizer-token");
  await expect(page).toHaveTitle("幹事用の募集管理 | teiin");
  await expect(page.getByRole("heading", { level: 1, name: "幹事用の募集管理" })).toBeFocused();
});
